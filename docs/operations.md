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

I installed the [Arr stack](../arr/compose.yaml) through TrueNAS and finished the core setup on November 8, 2026. All seven services are running. Profilarr, FlareSolverr, and Seerr also reported healthy; the other four do not have Compose health checks. I use Seerr for requests, Sonarr/Radarr for downloads and imports, and Jellyfin for playback. I explain how they fit together in my [service guide](services.md#media-automation).

### Before deployment

I keep media under one filesystem, `tank/data/media`. The `movies`, `tv`, and `torrents/{movies,tv}` paths are ordinary directories, not child datasets. Sonarr and Radarr need that shared filesystem for hardlinks. My existing music and audiobook libraries stay in place, with read-only overlays protecting them from the video importers.

I keep persistent state under `/mnt/tank/appdata` in six directories: `sonarr`, `radarr`, `prowlarr`, `bazarr`, `seerr`, and `profilarr`. FlareSolverr has no persistent state. The download/import/subtitle writers use UID/GID `568:568` and umask `002`. I check access to the relevant directories and files rather than resetting ownership or ACLs across the whole tree.

Before a deployment change, I back up the affected app state and check mounts, permissions, and port availability. These checks run on the **TrueNAS host**:

```bash
sudo zfs list -r -t filesystem -o name,used,avail,mountpoint tank/data/media
sudo ss -ltn
sudo docker compose --env-file /dev/null \
  -f /mnt/tank/stacks/arr/compose.yaml config --quiet
```

Quiet Compose validation passed after the removals. I also validated Caddy and compared the host/container Caddyfile hashes; they matched. I still need to confirm the Caddy reload and retired DNS cleanup. My editor environment has no Docker Compose or Caddy validator, so those checks belong on TrueNAS.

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

These ports bind to `10.10.10.10`, and the six private names resolve there through Hermes. I use the existing [Caddyfile](../caddy/Caddyfile) for their HTTPS routes. Profilarr's `ORIGIN` is the single URL `https://profilarr.home.arpa`.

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

I kept the retired apps' state under `/mnt/tank/appdata`, along with existing torrents and download categories. The old `lidarr` and `shelfmark-audiobooks` categories can remain unused. I removed the retired Caddy routes from source, but still need to confirm the reload and deletion of `lidarr.home.arpa` and `shelfmark.home.arpa` from Hermes. My Navidrome and Audiobookshelf routes stay in place.

### Remove Homepage and Cleanuparr

I removed Homepage and Cleanuparr from Compose and the Caddyfile, along with the Homepage templates. After quiet validation, I applied the existing Arr app's include through TrueNAS Edit/Save and checked that only the seven retained services were running. I kept `/mnt/tank/appdata/homepage`, including its private environment file, and `/mnt/tank/appdata/cleanuparr`.

I used this read-only check on the **TrueNAS host**:

```bash
sudo docker ps -a --filter 'name=ix-arr-' \
  --format 'table {{.Names}}\t{{.Status}}'
```

The remaining services are `sonarr`, `radarr`, `prowlarr`, `flaresolverr`, `bazarr`, `seerr`, and `profilarr`. Caddy validation passed and the host/container files matched. I still need to confirm that Caddy was reloaded and remove any retired `homepage.home.arpa` and `cleanuparr.home.arpa` DNS entries, alongside the earlier audio names. I preserve the Caddyfile inode and existing CA state when making those changes.

### Torrent cleanup

I use qBittorrent's seeding limits with Sonarr/Radarr's completed download handling. Both apps have **Remove Completed** enabled. My intended qBittorrent policy is to stop after `1440` minutes of total seeding, with ratio and inactive-seeding limits off. I use **Stop torrent**, leaving removal of successfully imported downloads to Sonarr/Radarr.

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
- Confirm the retired DNS entries and Caddy reload, and check Radarr's updated score minimum.
- Verify a TV hardlink, external subtitle download/write, and playback with subtitles/resume on both the TV and laptop.
- Check Seerr on my phone and notifications if I enable them.
- Review any remaining Sonarr, Radarr, and Bazarr System warnings.
- Check the six persistent Arr appdata locations against my [backup policy](backups.md#coverage-gaps) and test recovery.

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
