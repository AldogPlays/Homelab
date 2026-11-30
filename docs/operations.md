# Operations

> [Homelab](../README.md)

These are my notes for checking apps, working in the right shell, and deploying an approved change. Each command says where it runs. The container names are examples, so check them against the running setup.

## Start here

| Task or symptom | Procedure |
| --- | --- |
| Find a file in the right shell | [Host and container paths](#find-the-right-path) |
| Check an app's status, mounts, or configuration | [Inspect a TrueNAS app](#inspect-a-truenas-app) |
| Prepare and deploy a change | [Deployment workflow](#deployment-workflow) |
| Set up movie/TV requests, downloads, and playback | [Media stack setup](#media-stack-setup) |
| Restore automatic replacement of stalled episodes | [Cleanuparr setup and verification](#cleanuparr-stalled-downloads) |
| Caddy cannot see an edited route | [Compare host and container files](troubleshooting.md#caddy-route-present-on-host-but-missing-in-container) |
| Nextcloud rejects a hostname or IP | [Check allowed hosts](troubleshooting.md#nextcloud-untrusted-domain) |
| A long media transfer stopped | [Interrupted media copy](troubleshooting.md#interrupted-media-copy) |
| An application cannot access its files | [Storage permissions](troubleshooting.md#storage-permissions) |
| Git authentication fails | [Git authentication](#git-authentication) |
| Recover a database | [PostgreSQL recovery](postgres-recovery.md) |

I track the remaining DNS, proxy, storage, and Prometheus work from removing the AI apps in my [retirement checklist](migrations.md#local-ai-retirement).

Use [backups](backups.md#check-the-setup) to check protection jobs and [networking](networking.md) for the address/DNS reference.

## Find the right path

| Context | Repository | Application state |
| --- | --- | --- |
| TrueNAS host | `/mnt/tank/stacks` | `/mnt/tank/appdata/<app>` |
| code-server | `/workspace` | Its own persistent state is `/config` |
| Caddy container | Caddyfile at `/etc/caddy/Caddyfile` | `/data` and `/config` |

A host path and a container path can name the same underlying files differently. For example, `/mnt/tank/stacks/caddy/Caddyfile` on TrueNAS appears as `/workspace/caddy/Caddyfile` in code-server and `/etc/caddy/Caddyfile` in Caddy.

`/workspace` is a code-server mount, not a TrueNAS host path. A missing path in the wrong shell does not establish that the host file is missing.

<details>
<summary>Listing root-protected backup directories</summary>

Root-protected backup paths also need care: the shell expands wildcards before `sudo` runs. During backup setup, `sudo ls /mnt/tank/backups/databases/*` failed with zsh's `no matches found` even though the directories existed. Inspect them without a shell wildcard:

```bash
# TrueNAS host
sudo find /mnt/tank/backups/databases \
  -mindepth 1 -maxdepth 1 -type d -printf '%f  %m  %u:%g\n'
```

</details>

## Inspect a TrueNAS app

These checks show an app's status, image, user, mounts, and Compose validity. They do not deploy it. Full environment dumps and unreviewed request logs can expose credentials or session tokens.

<details>
<summary>App inspection commands</summary>

Run these commands on the **TrueNAS host**, replacing the example app/container names as appropriate:

```bash
sudo docker ps --filter name=ix-navidrome \
  --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'

sudo docker inspect ix-navidrome-navidrome-1 \
  --format 'Image: {{.Config.Image}} | User: {{.Config.User}}'

sudo docker inspect ix-navidrome-navidrome-1 \
  --format '{{range .Mounts}}{{println .Source " -> " .Destination}}{{end}}'

sudo docker compose -f /mnt/tank/stacks/navidrome/compose.yaml config --quiet
```

These inspect status, selected metadata, mounts, and Compose validity. They do not deploy the source file. Avoid sharing full environment dumps or unreviewed request logs, which can include credentials or session tokens.

</details>

## Deployment workflow

I deploy apps through TrueNAS **Apps → Install via YAML**, using an include that points to the Compose file on disk:

```yaml
include:
  - path: /mnt/tank/stacks/<app>/compose.yaml
```

The placeholder must be replaced with the app directory. Keep app directories at their established repository paths so includes continue to resolve.

Use the TrueNAS WebUI, CLI, or API for system configuration; avoid editing appliance-managed system files directly.

I keep documentation edits separate from deployment work. Before changing Compose, Dockerfiles, Caddy configuration, maintenance scripts, or live infrastructure, I review the affected services, data, and recovery steps.

<details>
<summary>Deployment checks</summary>

### For an authorized deployment change

1. Inspect the current image, ports, service identity, mounts, database dependencies, and data.
2. Read the relevant Compose source and identify required external settings without printing credentials.
3. Prepare an application-consistent backup and validate the proposed configuration and permissions.
4. Deploy through TrueNAS, then verify application behavior and persistence.
5. For migrations, retain the previous state until the replacement is verified.

I completed the `tank/Apps` migration and deleted that dataset. I use current backups for recovery. In my [migration history](migrations.md), I record what I retained, reset, and retired.

</details>

## Media stack setup

I installed the [Arr stack](../arr/compose.yaml) through TrueNAS and finished the core setup on November 8, 2026. The seven services retained then were running; Profilarr, FlareSolverr, and Seerr reported healthy at that check. Cleanuparr returned as the eighth service on November 29 and is processing queues. The current Compose file defines health checks for FlareSolverr, Seerr, and Cleanuparr; a current container-health result for Cleanuparr has not been recorded. I use Seerr for requests, Sonarr/Radarr for downloads and imports, and Jellyfin for playback. My [service guide](services.md#media-automation) explains how they fit together.

### Before deployment

I keep media under one filesystem, `tank/data/media`. The `movies`, `tv`, and `torrents/{movies,tv}` paths are ordinary directories, not child datasets. Sonarr and Radarr need that shared filesystem for hardlinks. My existing music and audiobook libraries stay in place, with read-only overlays protecting them from the video importers.

I keep persistent state under `/mnt/tank/appdata` in seven application locations: `sonarr`, `radarr`, `prowlarr`, `bazarr`, `seerr`, `profilarr`, and `cleanuparr`. FlareSolverr has no persistent state. The download/import/subtitle writers use UID/GID `568:568` and umask `002`. I check access to the relevant directories and files rather than resetting ownership or ACLs across the whole tree.

Before a deployment change, I back up the affected app state and check mounts, permissions, and port availability. These checks run on the **TrueNAS host**:

```bash
sudo zfs list -r -t filesystem -o name,used,avail,mountpoint tank/data/media
sudo ss -ltn
sudo docker compose --env-file /dev/null \
  -f /mnt/tank/stacks/arr/compose.yaml config --quiet
```

Quiet Compose validation passed after the earlier removals. I also validated Caddy and compared the host/container Caddyfile hashes; they matched at that time. Cleanuparr's restored private HTTPS route worked on November 29, but removal of the other retired DNS/proxy endpoints still needs checking. My editor environment has no Docker Compose or Caddy validator, so native validation belongs on TrueNAS.

### Deploy and connect

I update the existing TrueNAS app named `arr` through Edit/Save, keeping its YAML include pointed at `/mnt/tank/stacks/arr/compose.yaml`. I do not start a separate Compose project for it. The [normal deployment workflow](#deployment-workflow) covers a fresh installation.

The default Compose bridge connects the Arr services. I use internal service names between those containers and published host ports for apps in other stacks. qBittorrent keeps its existing Gluetun/PIA network arrangement.

| App | Internal URL | Private hostname | Host port |
| --- | --- | --- | --- |
| Sonarr | `http://sonarr:8989` | `sonarr.home.arpa` | 8989 |
| Radarr | `http://radarr:7878` | `radarr.home.arpa` | 7878 |
| Prowlarr | `http://prowlarr:9696` | `prowlarr.home.arpa` | 9696 |
| Bazarr | `http://bazarr:6767` | `bazarr.home.arpa` | 6767 |
| Seerr | `http://seerr:5055` | `seerr.home.arpa` | 5055 |
| Profilarr | `http://profilarr:6868` | `profilarr.home.arpa` | 6868 |
| Cleanuparr | `http://cleanuparr:11011` | `cleanuparr.home.arpa` | 11011 |

These ports bind to `10.10.10.10`, and the seven private names resolve there through Hermes. I use the existing [Caddyfile](../caddy/Caddyfile) for their HTTPS routes. Profilarr's `ORIGIN` is the single URL `https://profilarr.home.arpa`.

My other media endpoints are qBittorrent at `http://10.10.10.10:33080`, Jellyfin at `http://10.10.10.10:30013`, Navidrome at `http://10.10.10.10:30043`, and Audiobookshelf at `http://10.10.10.10:30067`. Credentials and API keys stay in runtime settings outside Git.

### Downloads and video libraries

I connected Sonarr and Radarr to qBittorrent at `10.10.10.10:33080`, with SSL off on that internal connection. I use these roots and category paths:

| App | Category | Intended qBittorrent save path | Library root |
| --- | --- | --- | --- |
| Radarr | `radarr` | `/data/torrents/movies` | `/data/movies` |
| Sonarr | `sonarr` | `/data/torrents/tv` | `/data/tv` |

I still check the actual save path when testing a new download. Older torrents can sit directly under `/data/torrents`; Elf is one example. That path still supports hardlinks into the library.

I connected Prowlarr to Sonarr and Radarr through their internal URLs, with `http://prowlarr:9696` as the address they use to reach Prowlarr. My video libraries started empty and now contain imported movies and TV episodes. Jellyfin reads `/media/movies` and `/media/tv`, excluding the torrents directory.

I finished Seerr setup using Jellyfin's host endpoint and the internal Sonarr/Radarr endpoints. Both are default servers with the `1080p Balanced` profile and their respective library roots. I left the separate 4K-server option off. Seerr recognizes the existing library, and I enabled scanning and automatic search for approved requests.

### Quality profiles

I use a modified Dictionarry `1080p Balanced` profile through Profilarr. My preference is English 1080p with 2160p as a fallback. The enabled qualities, from most to least preferred, are:

1. One group containing Bluray-1080p, WEBDL-1080p, and HDTV-1080p.
2. WEBDL-2160p.
3. Bluray-2160p.

I left 720p, SD, WEBRip, and remux qualities unchecked. Upgrades are disabled, so a 4K fallback will not automatically be replaced later by 1080p. HDR and HDR10+ each have a `-999999` custom-format score in both apps. My selected 2160p quality tiers score `301000`–`306000`, and 2160p WEB-DL scores `300000`; the selected 1080p formats score `860000`–`861000`.

I lowered the minimum custom-format score from `200000` to `0` after Community seasons 2 and 3 were rejected. The available 1080p BluRay season pack only matched the Season Pack format, giving it a score of `10`. After the change reached Sonarr, both seasons entered the queue. Lowering the score minimum does not enable unchecked qualities such as 720p; releases still have to meet the quality selection and total-score minimum. I keep profile edits in Profilarr and save/sync them to the apps. I still need to check that Radarr has the same updated minimum.

Profilarr's sync triggers are manual. Its optional parser container is not part of this stack.

### Subtitles

I connected Bazarr to `sonarr:8989` and `radarr:7878`, with SSL off. Its movie and TV paths match those apps, so I did not need path mappings.

I created an English language profile, accepting normal or hearing-impaired subtitles, and made it the default for newly added movies and series. I also assigned it to my existing movies; setting a default alone does not apply it retroactively. I enabled OpenSubtitles.com with hash matching and left AI/machine-translated results off.

Bazarr found embedded English subtitles in Elf and returned results from OpenSubtitles.com. I checked playback with subtitles in Jellyfin. I have not separately verified downloading and writing an external subtitle file.

### FlareSolverr for challenged indexers

I added FlareSolverr as an internal Prowlarr helper. Its official v3.5.2 image is pinned by manifest digest, uses the image's non-root user, and keeps browser scratch/configuration in disposable tmpfs mounts. I have not given it media access, persistent appdata, a host port, or a Caddy route. File/HTML logging is disabled, and container logs are bounded.

My proxy setup in **Prowlarr → Settings → Indexer Proxies** uses:

| Setting | Value |
| --- | --- |
| Name | FlareSolverr |
| Host | `http://flaresolverr:8191` |
| Request Timeout | 60 seconds initially |
| Tags | `flaresolverr` |

I use the same tag on indexers that need it, leaving the Prowlarr application tags alone. Prowlarr uses the helper when it detects Cloudflare and the tags match; a blank proxy tag disables its use. A healthy container or successful connection test does not guarantee that every challenge can be solved.

Some of these indexers fail intermittently even when a later test passes. I saw this with indexer warnings in Sonarr and Prowlarr during setup. I left the working configuration in place and will review repeated failures using the affected indexer's error, keeping credentials out of shared output.

References: [FlareSolverr v3.5.2](https://github.com/FlareSolverr/FlareSolverr/tree/v3.5.2), [Prowlarr proxy settings](https://wiki.servarr.com/prowlarr/settings#indexer-proxies).

### Remove audio automation from the existing app

I decided to keep Arr focused on movies and TV, so I removed Lidarr and Shelfmark from Compose and cleaned up the Prowlarr connection. I confirmed that neither container remains in the Arr app; qui is absent too. Navidrome and Audiobookshelf remain in their separate stacks with their existing mounts, libraries, and listening progress.

I kept the retired apps' state under `/mnt/tank/appdata`, along with existing torrents and download categories. The old `lidarr` and `shelfmark-audiobooks` categories can remain unused. I removed the retired Caddy routes from source, but still need to confirm those endpoints are no longer served and that `lidarr.home.arpa` and `shelfmark.home.arpa` were removed from Hermes. My Navidrome and Audiobookshelf routes stay in place.

### Remove Homepage and Cleanuparr

I removed Homepage and Cleanuparr from Compose and the Caddyfile, along with the Homepage templates. After quiet validation, I applied the existing Arr app's include through TrueNAS Edit/Save and checked that only the seven retained services were running. I kept `/mnt/tank/appdata/homepage`, including its private environment file, and `/mnt/tank/appdata/cleanuparr`.

I used this read-only check on the **TrueNAS host**:

```bash
sudo docker ps -a --filter 'name=ix-arr-' \
  --format 'table {{.Names}}\t{{.Status}}'
```

The seven services retained at that time were `sonarr`, `radarr`, `prowlarr`, `flaresolverr`, `bazarr`, `seerr`, and `profilarr`. Caddy validation passed and the host/container files matched. Cleanuparr [returned on November 29](#cleanuparr-stalled-downloads), and `cleanuparr.home.arpa` is now active again. Homepage and the earlier audio names remain retired; their DNS and served-route cleanup still need confirmation. I preserve the Caddyfile inode and existing CA state when making those changes.

### Cleanuparr: stalled downloads

I brought Cleanuparr back into the existing Arr app on November 29, 2026. Its private HTTPS UI is reachable, and live queue checks are issuing strikes to stuck Sonarr downloads. The first removal, blocklist entry, and successful replacement download still need verification.

The service uses official version `2.11.3`, pinned by its verified multi-platform manifest digest, UID/GID `568:568`, umask `077`, bounded container logs, and a `/health` check. It connects through APIs and has no media or Docker socket mount. Its non-root startup leaves storage ownership to the host.

#### Storage and deployment

The selected storage layout uses a dedicated ZFS dataset, `tank/appdata/cleanuparr`, with its root mounted at `/config`. The earlier ordinary directory blocked dataset creation even though it was absent from the Datasets list. The setup procedure preserved that directory under `cleanuparr-retired` before creating the dataset with the Apps preset and access for `apps:apps` (`568:568`). I reported setup complete afterward; a post-creation ZFS listing and archive check have not been recorded.

| Location | Purpose |
| --- | --- |
| `/mnt/tank/appdata/cleanuparr` | Dedicated dataset mountpoint, bound directly to `/config`; no `queue-cleaner` subfolder |
| `/mnt/tank/appdata/cleanuparr-retired` | Preservation location for the previous ordinary directory and old settings |
| `tank/data/media` | Existing shared media dataset; Cleanuparr needs no direct mount or new media datasets |

For maintenance, verify the dataset and access on the **TrueNAS host**:

```bash
sudo zfs list -o name,mountpoint tank/appdata/cleanuparr
sudo setpriv --reuid=568 --regid=568 --clear-groups \
  test -r /mnt/tank/appdata/cleanuparr
sudo setpriv --reuid=568 --regid=568 --clear-groups \
  test -w /mnt/tank/appdata/cleanuparr
sudo setpriv --reuid=568 --regid=568 --clear-groups \
  test -x /mnt/tank/appdata/cleanuparr
```

Compose has `create_host_path: false`; this prevents creation of a missing directory but does not prove an existing path is a dataset. Do not repeat the old directory move against the active dataset. The [dataset troubleshooting notes](troubleshooting.md#dataset-creation-reports-an-existing-path) explain the distinction. Snapshot coverage and recovery still need checking in the [backup notes](backups.md#coverage-gaps).

Manage updates through **Apps → arr → Edit → Save**, keeping the existing include:

```yaml
include:
  - path: /mnt/tank/stacks/arr/compose.yaml
```

Private access is `https://cleanuparr.home.arpa`, through Caddy to `10.10.10.10:11011`; direct access is `http://10.10.10.10:11011`. The private URL worked in the November 29 browser session. Keep the Hermes record pointing to `10.10.10.10` and preserve Caddy's CA state. For future proxy edits, compare the bound file and validate before reloading; see [Caddy troubleshooting](troubleshooting.md#caddy-route-present-on-host-but-missing-in-container). A fresh native Compose/Caddy validation result for this deployment has not been recorded.

#### Connections and cleanup policy

I added Sonarr and Radarr under **Media Managers**, and qBittorrent under **Download Clients**:

| Connection | API address | Credential source |
| --- | --- | --- |
| Sonarr | `http://sonarr:8989` | Sonarr Settings → General → Security |
| Radarr | `http://radarr:7878` | Radarr Settings → General → Security |
| qBittorrent | `http://10.10.10.10:33080` | Existing Web UI account |

Keys and passwords stay in the UI/runtime storage outside Git. Sonarr queue processing is evidenced by live strikes; Radarr was added, but its cleanup and replacement workflow has not yet been observed.

These are the intended settings from setup. They live in Cleanuparr's UI, **not in Compose**. The screenshots establish live operation and scheduling, but do not show every saved rule field or the saved strike limits.

| Setting | Setup policy |
| --- | --- |
| General → Dry Run | Off after reviewing simulated activity; live strikes confirmed |
| Queue Cleaner | Enabled, every 5 minutes; schedule confirmed |
| Stalled rule | 24 strikes; public torrents only; applies to All; completion range 0–100% |
| Reset Strikes on Progress | Enabled; minimum progress left blank |
| Change Category / Delete Private | Off |
| Downloading Metadata Max Strikes | 24 for the public-only queue; review this global setting before adding private torrents |
| Failed Import / Errored Max Strikes | 0; Force Import off |
| Slow Download Rules | None enabled |
| Process downloads with no content ID | Off |
| Seeker | Search Enabled on; 5-minute interval; Proactive Search off; schedule confirmed |
| Download Cleaner, Malware Blocker, Blacklist Sync | Off; dashboard shows them not scheduled |

With that policy, a matching public download accumulates strikes while it remains stuck. At the configured limit, Queue Cleaner removes it and blocklists the release through the media manager. Seeker queues a replacement search when searching is enabled. The intended 24 strikes at five-minute intervals allow roughly two hours of stalled checks; this is not a 24-hour timeout or a guaranteed completion time. Progress can reset stalled strikes.

Replacement searches still depend on working indexers and an eligible release under Sonarr/Radarr's existing quality settings. A scheduled Seeker job alone does not prove a replacement was found. Proactive Search is separate from replacement searches.

#### What is confirmed and what remains

The November 29 screenshots show four stalled downloads and one stuck downloading metadata. At 23:29, as displayed in the app, simulated data was purged when leaving Dry Run. At 23:30, all five had their first live strike. The earlier simulated counts did not carry into those live counts. Old dry-run messages remain historical evidence; use the newest events to assess current behavior.

| Check | Latest evidence |
| --- | --- |
| Cleanuparr UI and private HTTPS | Working; UI reports v2.11.3 |
| Queue Cleaner and Seeker schedules | Both every 5 minutes |
| Sonarr queue and download-client integration | Five live strike entries |
| Radarr integration | Added during setup; cleanup/search outcome unverified |
| Removal, blocklisting, replacement search and download | Not yet observed as a complete cycle |
| Container health, restart persistence, dataset metadata and recovery | Still need explicit checks |

Two existing issues also remain unresolved: Sonarr and Radarr warn that qBittorrent removes completed downloads, and several Prowlarr indexers have been unavailable for over six hours. See [torrent cleanup](#torrent-cleanup) and [indexer troubleshooting](troubleshooting.md#indexers-unavailable). Cleanuparr's live detection does not establish that either issue is fixed.

If many downloads stall together, inspect Gluetun/PIA as well as the torrents. Cleanuparr runs outside the VPN, so its own internet connectivity does not establish that qBittorrent's VPN is healthy. Completed downloads failing on paths, permissions, or disk space need the underlying import problem fixed.

Before future upgrades, preserve an application-consistent backup and verify the new version after deployment. An image downgrade does not undo database migrations. If retiring Cleanuparr again, remove only its service and route through the existing deployment workflow, retaining appdata and snapshots until a separate retention decision.

References: [installation](https://cleanuparr.github.io/docs/installation/detailed/), [v2.11.3 startup script](https://github.com/Cleanuparr/Cleanuparr/blob/v2.11.3/code/entrypoint.sh), [queue rules](https://cleanuparr.github.io/docs/configuration/queue-cleaner/), [Seeker](https://cleanuparr.github.io/docs/configuration/seeker/), [Dry Run](https://cleanuparr.github.io/docs/configuration/general/), [versioning](https://cleanuparr.github.io/docs/installation/versioning/).

### Torrent cleanup

My intended policy combines qBittorrent's seeding limits with Sonarr/Radarr's completed download handling. Both apps were configured with **Remove Completed** enabled. qBittorrent should use **Stop torrent** after `1440` minutes of total seeding, with ratio and inactive-seeding limits off, leaving removal of successfully imported downloads to Sonarr/Radarr.

The November 29 System pages in both apps warn that qBittorrent is set to remove completed downloads before import. That conflicts with the intended policy, and a correction has not been confirmed. Check **qBittorrent → Settings → BitTorrent → Seeding Limits** and set its action to **Stop torrent**; retain Sonarr/Radarr's completed-download handling. Recheck the warnings and observe an import/seeding/removal cycle. See [troubleshooting](troubleshooting.md#download-client-removes-completed-downloads).

I still need to observe a torrent completing that cycle. Existing torrents can have individual limits, and indexer seeding goals can override global settings. A torrent at 100% may still be seeding or queued; that alone does not mean it is ready for removal. I keep any tracker-specific requirements in mind when changing those limits.

### Finish and verify

I confirmed movie hardlinking with Elf on November 8. Both the download and library file had device `85`, inode `2593`, and link count `2`. My first search under `torrents/movies` found nothing because this download was directly under `torrents/`. Searching the whole media filesystem found both links:

```bash
# TrueNAS host; inode 2593 belongs to the Elf file checked during setup.
sudo find /mnt/tank/data/media -xdev -type f -inum 2593 \
  -exec stat -c 'device=%d inode=%i links=%h %n' {} +
```

Those paths share the video's data. Removing the torrent's link leaves the library file available to Jellyfin. It does not free that video's blocks while the library still holds a link.

The core stack is usable. My remaining checks are:

- Observe automatic torrent removal after import and the seeding limit.
- Confirm the retired DNS/proxy endpoints are gone, and check Radarr's updated score minimum.
- Verify a TV hardlink, external subtitle download/write, and playback with subtitles/resume on both the TV and laptop.
- Check Seerr on my phone and notifications if I enable them.
- Resolve the qBittorrent completed-download warning and failed Prowlarr indexers; review other Sonarr, Radarr, and Bazarr System warnings.
- Observe Cleanuparr remove and blocklist a stuck release, request a replacement, and get a new download; verify its settings persist after an intentional restart.
- Check all seven persistent Arr appdata locations against my [backup policy](backups.md#coverage-gaps), including the new Cleanuparr dataset, and test recovery.

I haven't established Jellyfin hardware acceleration; its Compose file has no GPU mapping. I check playback information and actual resource use before changing transcoding settings or adding resource limits. Container logs are bounded, while app-internal logs and backups have their own retention settings. I review release notes and backups before changing image pins, since rolling an image back may not reverse a database migration.

## Git authentication

I use the checkout's existing authentication. In code-server, that is a persistent SSH deploy key selected by repository-local `core.sshCommand`. Other environments can have their own HTTPS authentication without changing this checkout. An explicit SSH override once bypassed the working key selection and caused `Permission denied (publickey)`.

<details>
<summary>Git checks and credential precautions</summary>

Inspect repository state in **code-server**:

```bash
git -C /workspace status --short --branch
git -C /workspace diff --check
```

Preserve working credential helpers and SSH configuration. If authentication fails, inspect the relevant local configuration without sharing key contents or credential-bearing URLs. Review explicit file diffs before committing; `.gitignore` cannot detect a secret embedded inside a tracked file.

</details>
