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
| qBittorrent remains on loopback or has the wrong VPN port | [VPN recovery](#qbittorrent-vpn-recovery) |
| Caddy cannot see an edited route | [Compare host and container files](troubleshooting.md#caddy-route-present-on-host-but-missing-in-container) |
| Nextcloud rejects a hostname or IP | [Check allowed hosts](troubleshooting.md#nextcloud-untrusted-domain) |
| A long media transfer stopped | [Interrupted media copy](troubleshooting.md#interrupted-media-copy) |
| An application cannot access its files | [Storage permissions](troubleshooting.md#storage-permissions) |
| Git authentication fails | [Git authentication](#git-authentication) |
| Check Aegis synchronization | [Syncthing checks](#syncthing-checks) |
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

## Syncthing checks

I use the private Syncthing web UI to check device connectivity and folder status. I check that backups arrive after reconnecting over the LAN or WireGuard and review sync conflicts before removing files.

For Aegis, I check that a new encrypted backup reaches `/sync/aegis`, Syncthing versioning is enabled for that folder, and `tank/backups/aegis` has daily snapshots with one-month retention. I keep this backup dataset isolated from Nextcloud and cron. A successful transfer does not prove I can restore the vault. My [backup notes](backups.md#aegis-backups) keep the recovery checks together.

If a folder cannot sync, I compare its configured path with the [mount table](infrastructure.md#application-specific-paths), then check effective access for `568:568` on the affected dataset. I avoid recursive ownership changes across unrelated data.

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

I brought Cleanuparr back into the existing Arr app on November 29, 2026. Its private HTTPS UI is reachable, and live queue checks are issuing strikes to stuck Sonarr downloads. On November 30, I observed 10 removals and 10 completed replacement searches, with some searches grabbing alternatives. A replacement for On the Roam S01E03 finished and appeared in Sonarr. I have not separately inspected the blocklist entries.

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
| Seeker | Replacement searches confirmed at a 5-minute interval overnight; I subsequently enabled proactive search for Sonarr and Radarr, but its first completed cycle and final saved interval still need checking |
| Download Cleaner, Malware Blocker, Blacklist Sync | Off; dashboard shows them not scheduled |

With that policy, a matching public download accumulates strikes while it remains stuck. At the configured limit, Queue Cleaner removes it and blocklists the release through the media manager. Seeker queues a replacement search when searching is enabled. The intended 24 strikes at five-minute intervals allow roughly two hours of stalled checks; this is not a 24-hour timeout or a guaranteed completion time. Progress can reset stalled strikes.

Replacement searches still depend on working indexers and an eligible release under Sonarr/Radarr's existing quality settings. A scheduled Seeker job alone does not prove a replacement was found. Proactive Search is separate from replacement searches.

#### What is confirmed and what remains

The November 29 screenshots show four stalled downloads and one stuck downloading metadata. At 23:29, as displayed in the app, simulated data was purged when leaving Dry Run. At 23:30, all five had their first live strike. The earlier simulated counts did not carry into those live counts. Old dry-run messages remain historical evidence; use the newest events to assess current behavior.

| Check | Latest evidence |
| --- | --- |
| Cleanuparr UI and private HTTPS | Working; UI reports v2.11.3 |
| Queue Cleaner and Seeker schedules | Both observed every 5 minutes before the proactive-search changes; Queue Cleaner policy remains every 5 minutes |
| Sonarr queue and download-client integration | Five live strike entries |
| Radarr integration | Added during setup; cleanup/search outcome unverified |
| Removal, replacement search and download | November 30: 10 removals, 10 completed replacement searches, and S01E03 downloaded/imported; blocklist entries still need a separate check |
| Container health, restart persistence, dataset metadata and recovery | Still need explicit checks |

Two existing issues also remain unresolved: Sonarr and Radarr warn that qBittorrent removes completed downloads, and several Prowlarr indexers have been unavailable for over six hours. See [torrent cleanup](#torrent-cleanup) and [indexer troubleshooting](troubleshooting.md#indexers-unavailable). Cleanuparr's live detection does not establish that either issue is fixed.

If many downloads stall together, inspect Gluetun/PIA as well as the torrents. Cleanuparr runs outside the VPN, so its own internet connectivity does not establish that qBittorrent's VPN is healthy. Completed downloads failing on paths, permissions, or disk space need the underlying import problem fixed.

Before future upgrades, preserve an application-consistent backup and verify the new version after deployment. An image downgrade does not undo database migrations. If retiring Cleanuparr again, remove only its service and route through the existing deployment workflow, retaining appdata and snapshots until a separate retention decision.

References: [installation](https://cleanuparr.github.io/docs/installation/detailed/), [v2.11.3 startup script](https://github.com/Cleanuparr/Cleanuparr/blob/v2.11.3/code/entrypoint.sh), [queue rules](https://cleanuparr.github.io/docs/configuration/queue-cleaner/), [Seeker](https://cleanuparr.github.io/docs/configuration/seeker/), [Dry Run](https://cleanuparr.github.io/docs/configuration/general/), [versioning](https://cleanuparr.github.io/docs/installation/versioning/).

### qBittorrent VPN recovery

On November 30, I prepared this change after finding qBittorrent bound to `lo` and manually switching it to `tun0`. On December 2, I confirmed the helper was mounted and the localhost qBittorrent preferences endpoint returned HTTP 200. Gluetun's settings also showed the shared port-file path and callbacks. Those checks establish that the integration is present; by themselves they do not establish that the helper process repairs settings successfully.

The [Compose file](../qbittorrent/compose.yaml) retains Gluetun's immediate forwarding callbacks and adds a supervised [recovery helper](../qbittorrent/scripts/sync-port.sh) inside qBittorrent. Every 30 seconds, the helper checks Gluetun's loopback health endpoint and reads its assigned port. With a healthy VPN and valid port, it compares qBittorrent's settings, restores `tun0` and the assigned port when needed, clears any fixed interface address, and verifies the result. Random ports and UPnP stay disabled. Failed checks retry on later passes; API responses and credentials are not logged.

The helper runs as `abc` (`568:568`) using LinuxServer's custom-service support. Both script directories are mounted read-only. The new ordinary directory `/mnt/tank/appdata/qbittorrent/port-forward` contains only Gluetun's port file and is read-only in qBittorrent. It belongs under the existing qBittorrent appdata dataset; no new dataset is needed. Gluetun's credentials stay in the existing private environment file and its separate state directory.

#### PIA certificate mismatch and empty port file

After the December 2 restart, qBittorrent returned to loopback (reported as `lo0`). I restored `tun0`, but `/run/port-forward/port` was still zero bytes. Gluetun build `809600f` completed its OpenVPN connection, then rejected the PIA forwarding API certificate: the endpoint presented `Server-12913-2a`, while Gluetun expected `Server-12913-0a`. Forwarding retries continued without publishing an assigned port. This is a forwarding failure after tunnel establishment; it does not establish that the tunnel itself is down. A suppressed failure from `/gluetun-entrypoint healthcheck` in the qBittorrent shell is also inconclusive because that executable belongs to the Gluetun container.

Stale server metadata or an inconsistent PIA endpoint can cause this mismatch. I refresh the server list before reconnecting. The helper cannot create a PIA port assignment, and a saved historical port in Gluetun's output does not prove it is currently bound. I leave certificate verification enabled and do not copy a cached port into the shared file.

In **TrueNAS → Apps → qbittorrent → Shell**, I select the **gluetun container**, then run:

```sh
/gluetun-entrypoint update -providers "private internet access"
```

This command is verified against the CLI source for build `809600f`. It refreshes PIA's server metadata in the existing persistent `/gluetun/servers` storage. It can take about a minute. I require a successful exit before continuing; if it fails, I inspect the updater error rather than deleting VPN state or relaxing its validation. This refresh does not reconnect the running VPN process.

After a successful refresh, I apply the complete TrueNAS app using the Edit/Save procedure below. The Compose change adds `UPDATER_PERIOD: "480h"` for later refreshes of the configured provider; this 20-day interval follows Gluetun's guidance against frequent provider polling. The interval does not replace the initial manual refresh or guarantee that a provider endpoint will always be consistent. The refreshed catalogue persists under the existing appdata mount. If the same certificate mismatch remains after reconnecting, I review the newly selected server and choose another PIA region before considering an upstream bug; I do not repeatedly change qBittorrent's port.

Once Gluetun publishes a valid port and its health endpoint succeeds, the helper should apply it on a subsequent 30-second pass. On December 2, I ran the updater in the Gluetun shell; it returned without reporting an error. After the refresh/reapply procedure, I reported that the setup looked good. I record this as reported recovery, rather than an independently captured port comparison or proof that the helper repaired a missed callback. Automatic recovery through a subsequent restart remains unverified; I use the checks below during the next planned restart.

#### Apply after review

A plain container restart does not apply changes to Compose. I reapply the existing TrueNAS app to load the updater setting. The recovery service is designed to start with qBittorrent and retry until the VPN, forwarded port, and API are ready.

For immediate manual recovery, I set **Settings → Advanced → Network interface** to `tun0` and **Optional IP address to bind to** to **All addresses**. In **Connection**, I use PIA's current forwarded port, with random ports and UPnP disabled. I save the settings. The interface change alone does not verify incoming connectivity; the port must match the VPN assignment.

1. I confirm **qBittorrent → Settings → Web UI → Bypass authentication for clients on localhost** is enabled. Both the existing callbacks and the helper need it. LAN authentication remains enabled.
2. I preserve the current app configuration and an application-consistent appdata backup. On TrueNAS, I confirm the two script directories exist under `/mnt/tank/stacks/qbittorrent` and the custom-service launcher is executable. Compose creates the new port directory if it is missing; I do not move or replace the existing qBittorrent dataset.
3. I run quiet Compose validation on the TrueNAS host. My editor has no Docker/Compose validator or live container access. Its shell syntax, YAML parsing, and mock API tests passed, but those checks do not establish live behavior.
4. After deployment approval, I use **Apps → qbittorrent → Edit → Save** with the existing include pointing to `/mnt/tank/stacks/qbittorrent/compose.yaml`. The include is `include:` followed by an indented `- path: /mnt/tank/stacks/qbittorrent/compose.yaml`. I apply the whole app so both services receive the mounts and share the same network namespace; I do not start another Compose project. This can briefly interrupt downloads and seeding. The repository files are already on the host through the `/workspace` mount; committing or pushing them is not required for this local deployment.
5. I run the checks below and confirm the interface and listening port in the Web UI. For a later, explicitly planned VPN-reconnect test, I verify the helper restores the new assignment and downloads resume without manually changing the interface.

These preflight commands run on the **TrueNAS host**; I replace the example container name with the actual running name:

```bash
sudo docker ps --filter name=qbittorrent \
  --format 'table {{.Names}}\t{{.Status}}'
sudo test -x /mnt/tank/stacks/qbittorrent/custom-services.d/vpn-port-sync
sudo docker exec ix-qbittorrent-qbittorrent-1 sh -c \
  'command -v curl && command -v jq && command -v s6-setuidgid'
sudo docker compose -f /mnt/tank/stacks/qbittorrent/compose.yaml config --quiet
```

After deployment, I use these read-only checks on the **TrueNAS host**. They print only the numeric forwarding assignment and selected non-secret preferences:

```bash
sudo docker exec --user 568:568 ix-qbittorrent-qbittorrent-1 \
  test -r /run/port-forward/port
sudo docker exec ix-qbittorrent-qbittorrent-1 \
  curl --noproxy '*' --fail --silent --max-time 5 --output /dev/null http://127.0.0.1:9999/
sudo docker exec ix-qbittorrent-qbittorrent-1 cat /run/port-forward/port
sudo docker exec ix-qbittorrent-qbittorrent-1 sh -c \
  'curl --noproxy "*" --fail --silent --max-time 5 http://127.0.0.1:33080/api/v2/app/preferences | jq "{listen_port, current_network_interface, current_interface_address, random_port, upnp}"'
```

I expect `tun0`, the same nonzero port in both outputs, an empty interface address, and `false` for random ports and UPnP. A localhost HTTP 403 means the API bypass needs checking. An unreadable port file needs a targeted permission check; I do not recursively change ownership across appdata. DHT and peer connections can take time to recover, and the firewalled indicator is not a substitute for checking these values.

Gluetun's firewall remains the VPN isolation boundary. The helper cannot repair an unhealthy VPN, an unavailable API, or a shared network namespace orphaned by recreating only Gluetun. Compose waits for Gluetun health at startup, and `depends_on.restart: true` coordinates explicit Compose dependency restarts; it does not handle every container crash. If Gluetun is recreated independently, I reapply the complete TrueNAS app. The status-file integration is supported by the current Gluetun configuration but is marked for removal in Gluetun v4; I review it before upgrading the image.

For rollback, I restore the previous qBittorrent Compose configuration and reapply the same TrueNAS app. That removes the helper mounts and restores the original port-file location and callbacks. I retain the appdata and completed media, then verify the VPN interface and forwarded port manually. I do not revert unrelated repository changes.

I can rerun the isolated recovery tests from the repository with `node --test qbittorrent/tests/sync-port.test.mjs` where Node, `/bin/sh`, curl, and jq are available. In code-server, the Node executable is `/app/code-server/lib/node`. The tests use temporary files and mock loopback HTTP servers; they do not connect to the live apps.

References: [Gluetun port forwarding and localhost API access](https://github.com/qdm12/gluetun-wiki/blob/main/setup/advanced/vpn-port-forwarding.md), [server-list updates](https://github.com/qdm12/gluetun-wiki/blob/main/setup/servers.md), [update CLI for build 809600f](https://github.com/passteque/gluetun/blob/809600f56f2215e0fe8cddd85fc0874bba2e450c/internal/cli/update.go), [upstream PIA certificate-mismatch discussion](https://github.com/passteque/gluetun/issues/3295), [LinuxServer custom services](https://docs.linuxserver.io/general/container-customization/#custom-services), [Compose dependency restarts](https://docs.docker.com/compose/how-tos/startup-order/).

### Torrent cleanup

My intended policy combines qBittorrent's seeding limits with Sonarr/Radarr's completed download handling. Both apps were configured with **Remove Completed** enabled. qBittorrent should use **Stop torrent** after `1440` minutes of total seeding, with ratio and inactive-seeding limits off, leaving removal of successfully imported downloads to Sonarr/Radarr.

The November 29 System pages in both apps warn that qBittorrent is set to remove completed downloads before import. That conflicts with the intended policy, and a correction has not been confirmed. Check **qBittorrent → Settings → BitTorrent → Seeding Limits** and set its action to **Stop torrent**; retain Sonarr/Radarr's completed-download handling. Recheck the warnings and observe an import/seeding/removal cycle. See [troubleshooting](troubleshooting.md#download-client-removes-completed-downloads).

I still need to observe a torrent completing that cycle. On November 30, On the Roam S01E03 was imported into Sonarr and remained at 100% in qBittorrent with a Seeding status. That is expected while its seeding goal remains unmet: `1440` minutes means 24 hours of seeding, not 24 hours since adding the torrent. I have not verified its individual limit or elapsed seeding time. Existing torrents and indexer seeding goals can override global settings. I check the torrent's own limits, the global Stop torrent action, and Sonarr/Radarr's Remove Completed setting before changing retention. Cleanuparr's 24-strike rule applies to stuck downloads, not this completed episode. [Sonarr documents the import and seeding conditions for removal](https://wiki.servarr.com/sonarr/settings#completed-download-handling).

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
- Inspect Cleanuparr blocklist entries and the first proactive-search cycle; verify its settings persist after an intentional restart. Removal, replacement searches, and one replacement import have been observed.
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

## FileBrowser Quantum setup

Status: Quantum and ONLYOFFICE integration are configured in source. ONLYOFFICE was reported running on December 6, 2026; end-to-end editing, restart persistence, and backup coverage still need confirmation. The steps below document installation and recovery prerequisites. The files in this repository are already visible at `/mnt/tank/stacks` on TrueNAS; a Git commit/push is not required to install locally.

### 1. Create the storage

In TrueNAS **Datasets**, create these children under the existing parents:

| Parent | New child | Resulting dataset | Purpose / container mount |
| --- | --- | --- | --- |
| `tank/appdata` | `quantum` | `tank/appdata/quantum` | SQLite database and cache at `/home/filebrowser/data` |
| `tank/data` | `quantum` | `tank/data/quantum` | Uploaded/user files at `/files` |

Use the **Apps** preset and give `apps:apps` (UID/GID `568:568`) read/write/traverse access on each new dataset, with inheritance for new files/directories. Check effective access through the parent directories. Apply permissions only to these new datasets, not recursively to `tank`, `appdata`, or `data`. No SMB share is required. Inherit the existing compression settings and leave deduplication off.

If either path already exists, inspect its dataset status before proceeding. Do not delete or hide existing contents by creating a dataset over an ordinary directory; follow [the existing-path procedure](troubleshooting.md#dataset-creation-reports-an-existing-path).

Reuse the existing `tank/stacks` dataset for the repository's `quantum` directory; it is an ordinary directory, not a new dataset. Do not reuse `tank/data/files`: that holds Nextcloud-managed files. Direct modifications there bypass Nextcloud's file index. Leave Immich's managed photo storage alone too. For future media browsing, reuse `tank/data/media` through an explicit additional mount (initially read-only) and matching Quantum source; keep its hardlink layout intact.

Before initial installation, create Quantum's private `onlyoffice.env` as described under [Connect Quantum when ready](#connect-quantum-when-ready). Its Compose definition now requires this file even for the first start. Reuse the existing shared JWT secret when reinstalling.

On the **TrueNAS host**, verify the datasets and effective access:

```bash
sudo zfs list -o name,mountpoint tank/appdata/quantum tank/data/quantum
sudo setpriv --reuid=568 --regid=568 --clear-groups sh -c '
  for path in /mnt/tank/appdata/quantum /mnt/tank/data/quantum; do
    test -r "$path" && test -w "$path" && test -x "$path" || exit 1
  done
  test -r /mnt/tank/stacks/quantum/config.yaml
'
sudo ss -ltn 'sport = :30082'
sudo docker compose -f /mnt/tank/stacks/quantum/compose.yaml config --quiet
```

The port check should show no listener. Also check existing TrueNAS app port allocations, including stopped apps. Stop if another app owns port 30082. Bind mounts have `create_host_path: false` so missing storage fails instead of silently creating directories; that does not itself verify ZFS dataset identity.

### 2. Install the TrueNAS app

Open **Apps → Install via YAML**, name the app **quantum**, and enter:

```yaml
include:
  - path: /mnt/tank/stacks/quantum/compose.yaml
```

Save/install and wait for the app to become healthy. Manage future changes through this same TrueNAS app's Edit/Save flow; do not create a second project with `docker compose up`. The image tracks the upstream stable release channel, not an immutable digest; review updates before pulling.

### 3. Add DNS and load the Caddy route

In Hermes's existing local DNS configuration, add `quantum.home.arpa` pointing to `10.10.10.10`. This matches the lab's other private names; no public DNS or router port forwarding is needed.

On TrueNAS, confirm the current Caddy container name with `sudo docker ps --format '{{.Names}}'`. The following commands use the existing documented name. Compare the hashes before validation/reload:

```bash
sudo sha256sum /mnt/tank/stacks/caddy/Caddyfile
sudo docker exec ix-caddy-caddy-1 sha256sum /etc/caddy/Caddyfile
sudo docker exec ix-caddy-caddy-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

Both hashes must match and validation must pass. If the container sees an old file, use [the Caddy bind-mount troubleshooting procedure](troubleshooting.md#caddy-route-present-on-host-but-missing-in-container) before proceeding. When ready to apply the route:

```bash
sudo docker exec ix-caddy-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Preserve Caddy's existing CA state. Clients need to trust the existing public Caddy root certificate, just as for the other `.home.arpa` services.

### 4. First login and verification

Open Quantum's logs privately in the TrueNAS UI and find the one-time initial admin password. Do not paste logs/passwords into chat or Git. Open **https://quantum.home.arpa**, log in as **admin**, and set a new password when prompted. Save it in the password manager. No admin password is embedded in Compose/config, so startup does not reset a password changed through the UI.

Upload a disposable file, download it and compare the contents, then rename and delete it. Verify Files points at the new user-data dataset and no other app data is exposed. Reapply/restart Quantum through TrueNAS and verify login and retained files survive. Confirm container health. If adding other users, restrict their scopes and permissions first: the configured Files source is enabled for all new users and does not automatically create private per-user folders.

The configuration is mounted read-only from Git. Make server/source/auth changes in `quantum/config.yaml`, then reapply the app; do not put secrets there or use a UI action that saves secrets/configuration back to that file. User accounts and application state persist in appdata.

### 5. Recovery and snapshots

Verify the new datasets are included in the existing recursive `tank/appdata` and `tank/data` snapshot tasks and that successful child snapshots exist. The intended schedules are in [backups](backups.md#snapshot-policy); coverage has not been checked for Quantum. SQLite is outside the PostgreSQL export job. For a consistent recovery point, stop Quantum through TrueNAS before snapshotting its appdata and files together, then start it again. Test recovery of both into separate locations. Local snapshots do not survive loss of `tank`.

If installation fails, stop Quantum in TrueNAS and retain both datasets while diagnosing. Remove only its route/DNS record if abandoning the installation; keep the other Caddy routes and CA state intact.

Upstream references: [Docker setup and first login](https://filebrowserquantum.com/en/docs/getting-started/docker/), [source configuration](https://filebrowserquantum.com/en/docs/configuration/sources/), [password authentication](https://filebrowserquantum.com/en/docs/configuration/authentication/password/), and [server configuration](https://filebrowserquantum.com/en/docs/configuration/server/).

## ONLYOFFICE Docs Community Edition setup

Status: ONLYOFFICE reported running on December 6, 2026. Quantum integration URLs and its private environment-file reference are now configured in source; secret-file setup, Quantum reapplication, and end-to-end save verification remain pending. The official `onlyoffice/documentserver:latest` tag follows released Docs builds and can be pulled through TrueNAS updates; review release/migration notes before updating.

### Storage and secret

Create **tank/appdata/onlyoffice** in TrueNAS Datasets, under the existing appdata parent. Use a Generic dataset with POSIX permissions so the image's root startup can initialize ownership for its internal services. Do not force `568:568` or apply Quantum's ownership recursively here. If the path already exists, inspect it and preserve its contents before creating a dataset. Create ordinary directories `data`, `logs`, and `lib` inside this dataset on the TrueNAS host:

```bash
sudo zfs list -o name,mountpoint tank/appdata/onlyoffice
sudo mkdir -p /mnt/tank/appdata/onlyoffice/{data,logs,lib}
```

There is no new user-data dataset: original documents stay in Quantum's `tank/data/quantum`. ONLYOFFICE retrieves and saves them through Quantum's API. Allow capacity for temporary document copies and logs in appdata, and verify recursive appdata snapshot coverage. The image's current Community storage layout is described in the [official Docker README](https://github.com/ONLYOFFICE/Docker-DocumentServer#storing-data).

Create a long random secret in your password manager. Using a private editor on TrueNAS, create `/mnt/tank/appdata/onlyoffice/onlyoffice.env` containing `JWT_SECRET=` followed by that value. Make it root-owned and mode 600. Keep the value stable across updates and out of Git/chat. Do not leave it empty: an automatically generated replacement would break integration. Compose requires this environment file before installation.

### Install and proxy

On TrueNAS, check the host port is unused and validate without printing resolved secrets:

```bash
sudo ss -ltn 'sport = :30083'
sudo docker compose -f /mnt/tank/stacks/onlyoffice/compose.yaml config --quiet
```

Check stopped apps' port allocations too. In **Apps → Install via YAML**, name the app **onlyoffice** and enter:

```yaml
include:
  - path: /mnt/tank/stacks/onlyoffice/compose.yaml
```

Allow several minutes for initialization. Add Hermes DNS `onlyoffice.home.arpa → 10.10.10.10`. Compare host/container Caddyfile hashes, validate, then reload using the [Quantum proxy steps](#3-add-dns-and-load-the-caddy-route). Preserve the existing CA state. The browser must trust that CA for both Quantum and ONLYOFFICE.

Verify `https://onlyoffice.home.arpa/healthcheck` returns `true`. ONLYOFFICE Docs is an editor backend; it does not provide a separate file-manager login. The default landing page does not prove document saving works. Keep access private to the LAN/WireGuard.

### Connect Quantum when ready

Create `/mnt/tank/appdata/quantum/onlyoffice.env` privately with `FILEBROWSER_ONLYOFFICE_SECRET=` followed by exactly the same JWT secret. Keep it root-owned, mode 600; Compose reads it on the host. Quantum Compose now contains this reference under `services.quantum` (do not add it twice):

```yaml
    env_file:
      - /mnt/tank/appdata/quantum/onlyoffice.env
```

The following integration URLs are already configured in `quantum/config.yaml`. The fragment omits the other existing settings; do not replace the complete configuration with it:

```yaml
http:
  # Keep the existing listen, port and externalUrl fields.
  internalUrl: http://10.10.10.10:30082

integrations:
  office:
    url: https://onlyoffice.home.arpa
    internalUrl: http://10.10.10.10:30083
```

The browser uses HTTPS; the servers communicate over the private LAN ports. This avoids requiring the containers to trust Caddy's private CA, without disabling certificate verification. ONLYOFFICE's `ALLOW_PRIVATE_IP_ADDRESS` setting permits the private callback/download address; metadata addresses remain blocked. There is no shared Docker network requirement, but both containers must reach these host ports. Never put the JWT secret in the tracked YAML or save it through a UI action that writes configuration there.

Validate Quantum Compose quietly, then reapply the existing Quantum app in TrueNAS. Open a disposable DOCX through Quantum, edit it, close the editor and allow the save callback to complete. Reopen and download the document to verify the change reached Quantum's storage. Repeat after restarting the apps. A working editor or healthcheck alone does not prove save-back works. Check user/source modify permissions if editing is unavailable.

### Updates and recovery

Manage both apps through TrueNAS. Before updates, close active editing sessions and verify saves have reached Quantum, then preserve appdata and document snapshots. Keep the shared JWT secret unchanged. Protect originals with Quantum's data snapshots and test recovery; ONLYOFFICE's temporary cache is not a document backup. To disable integration, remove the office integration block from Quantum and reapply it; keep stored datasets while diagnosing.

Local YAML parsing and source consistency checks do not replace native Compose/Caddy validation or end-to-end runtime testing on TrueNAS. ONLYOFFICE startup is user-reported; this configuration change has not reapplied Quantum or verified runtime integration.

References: [ONLYOFFICE installation](https://helpcenter.onlyoffice.com/docs/installation/community/docker/installing/install), [release-image updates](https://helpcenter.onlyoffice.com/docs/installation/community/docker/update), and [Quantum integration settings](https://filebrowserquantum.com/en/docs/integrations/office/configuration/).
