# Services and clients

> [Homelab](../README.md)

I keep 18 TrueNAS app stack definitions in this repository (Quantum and ONLYOFFICE deployment verification is pending), including my [Arr stack](../arr/compose.yaml). I use this page to record what I run and which clients I connect. Each app name links to its Compose file, where I keep image versions, ports, mounts, and service identities—the users and groups the containers run as. I keep web names and proxy routes in my [Caddyfile](../caddy/Caddyfile).

I removed Open WebUI, LiteLLM, and SearXNG from TrueNAS and this repository. I track the remaining DNS, proxy, and Prometheus cleanup in my [retirement notes](migrations.md#local-ai-retirement).

My [network notes](networking.md#local-and-remote-service-access) cover HTTPS, DNS, and remote access. The [operations notes](operations.md) cover deployment and checks.

## Personal cloud

| Service | What I use it for |
| --- | --- |
| [Nextcloud](../nextcloud/compose.yaml) | Files, calendar, contacts, and bookmarks |
| [Immich](../immich/compose.yaml) | Photo and video archive |
| [Syncthing](../syncthing/compose.yaml) | Encrypted Aegis backup copies |
| [Vaultwarden](../vaultwarden/compose.yaml) | Password vault |
| [Joplin Server](../joplin/compose.yaml) | Notes synchronization |
| [Actual Budget](../actual-budget/compose.yaml) | Budgeting with SimpleFIN imports |
| [LubeLogger](../lubelogger/compose.yaml) | Truck maintenance, modifications, and fuel |

### FileBrowser Quantum

[Quantum Compose](../quantum/compose.yaml) and its [configuration](../quantum/config.yaml) define the file browser and office integration. It runs as `568:568`, tracks the upstream `stable` image channel, and uses `https://quantum.home.arpa` through Caddy to `10.10.10.10:30082`. The ONLYOFFICE connection is configured in source; end-to-end save and restart checks still need confirmation. Follow the [Quantum setup walkthrough](operations.md#filebrowser-quantum-setup).

Quantum has its own appdata and user-file datasets. It does not mount Nextcloud's `data/files`, Immich's `data/photos`, media, backups, or other apps' state. Password login is enabled and public signup is disabled. The initial Files source is shared by users created in Quantum; review scopes before adding other users.

### ONLYOFFICE Docs Community Edition

[ONLYOFFICE Compose](../onlyoffice/compose.yaml) provides the document editor for Quantum integration. It follows the official `onlyoffice/documentserver:latest` release channel, with `https://onlyoffice.home.arpa` proxying to `10.10.10.10:30083`. Runtime storage and the private JWT environment file live under `appdata/onlyoffice`; it has no direct user-file mount. It uses the image's default service initialization rather than forcing UID 568. See [installation and Quantum integration](operations.md#onlyoffice-docs-community-edition-setup). ONLYOFFICE was reported running on December 6, 2026; editor save-back and restart persistence have not been independently verified.

### Syncthing

I run [Syncthing](../syncthing/compose.yaml) on TrueNAS to copy automatic encrypted Aegis backups from my phone over the LAN or WireGuard. Aegis encrypts the backups before synchronization.

The stack uses version `2.1.7` with UID/GID `568:568`. I keep its state under `appdata/syncthing`, separate from the [synchronized backup dataset](infrastructure.md#application-specific-paths). The web UI is at `https://syncthing.home.arpa`; file transfers use a separate [private connection](networking.md#syncthing).

I keep Aegis backups isolated from Nextcloud and protect their history with Syncthing versioning and daily ZFS snapshots retained for one month.

## Media and games

| Service | What I use it for |
| --- | --- |
| [Jellyfin](../jellyfin/compose.yaml) | Movies and TV |
| [Audiobookshelf](../audiobookshelf/compose.yaml) | Purchased audiobook library |
| [Navidrome](../navidrome/compose.yaml) | Music library |
| [Downtify](../downtify/compose.yaml) | Music downloads for Navidrome/Navic |
| [Crafty 4](../crafty-4/compose.yaml) | Minecraft server management |

I use [Prometheus](infrastructure.md#prometheus) for remote gaming through Apollo and Steam Big Picture. I keep that on its own PC, with dedicated game servers on TrueNAS.

### Media automation

I run eight services together as one TrueNAS [Arr app](../arr/compose.yaml). Jellyfin, Navidrome, Audiobookshelf, qBittorrent/Gluetun, and Caddy stay in their established stacks. I have connected the apps, imported media, and checked Jellyfin playback with subtitles. My [operations notes](operations.md#media-stack-setup) cover the setup and remaining checks; the web routes live in the existing [Caddyfile](../caddy/Caddyfile).

| Media | Discover and acquire | Recognize existing files | Play |
| --- | --- | --- | --- |
| Movies | Seerr → Radarr | Radarr | Jellyfin on TV/laptop |
| TV | Seerr → Sonarr | Sonarr | Jellyfin on TV/laptop |

I use Seerr for movie/TV requests, Jellyfin for playback, and qBittorrent's Web UI for download management. Cleanuparr returned on November 29, 2026 after an earlier removal. Its private HTTPS UI is reachable, Sonarr/Radarr and qBittorrent have been added, and I observed stalled-download removals and replacement searches overnight. On November 30, a replacement episode reached 100% and appeared in Sonarr; the remaining episodes were still missing. The [operations notes](operations.md#cleanuparr-stalled-downloads) describe the dedicated `tank/appdata/cleanuparr` dataset, intended cleanup policy, and remaining checks. Navidrome and Audiobookshelf remain independent libraries; Downtify handles music acquisition in its own stack.

I deployed Downtify on November 23, 2026 through TrueNAS with an `include` pointing to `/mnt/tank/stacks/downtify/compose.yaml`. It uses `568:568`, with private HTTPS at `https://downtify.home.arpa` through Caddy to `10.10.10.10:30081`. Downloads use normal outbound internet access, outside Gluetun/PIA. Dataset ownership, directory permissions, port availability, and quiet Compose validation passed before installation. A download through to Navic playback, playlist import, restart persistence, and backup/restore still need verification.

| Stack service | Responsibility |
| --- | --- |
| Sonarr / Radarr | TV/movie monitoring, downloads, and hardlink imports |
| Prowlarr | Indexers shared by the acquisition tools |
| FlareSolverr | Internal browser helper for selected indexers reporting Cloudflare challenges |
| Bazarr | Movie/TV subtitles |
| Seerr | Movie/TV discovery and requests |
| Profilarr | Sonarr/Radarr quality configuration |
| Cleanuparr | Remove stuck downloads, blocklist releases, and request replacements through Sonarr/Radarr |

```mermaid
flowchart TD
    Seerr --> Video[Sonarr / Radarr]
    Video --> Q[qBittorrent through existing Gluetun]
    P[Prowlarr indexers] -.-> Video
    P -. challenged indexers .-> F[FlareSolverr browser helper]
    C[Cleanuparr] -. queue cleanup and replacement searches .-> Video
    C -. download status .-> Q
    Q --> D[torrents/]
    subgraph Dataset[One dataset: tank/data/media]
        D -->|Sonarr / Radarr hardlink| V[movies/ and tv/]
    end
    V --> J[Jellyfin]
```

I removed Lidarr and Shelfmark and cleaned up their Prowlarr connection. At the removal check, they, qui, Homepage, and Cleanuparr were absent from the running Arr app; only Cleanuparr has since returned. I retained the retired apps' appdata and existing torrents/categories, along with my music, audiobooks, and player databases. The [removal notes](operations.md#remove-audio-automation-from-the-existing-app) track the remaining DNS and proxy checks.

## Supporting services

| Service | What I use it for |
| --- | --- |
| [Caddy](../caddy/compose.yaml) | Private HTTPS reverse proxy |
| [code-server](../code-server/compose.yaml) | Browser editor and Git workspace |
| [qBittorrent + Gluetun](../qbittorrent/compose.yaml) | Downloads through PIA |

## Clients and everyday use

| Service | Clients and workflow |
| --- | --- |
| Nextcloud | Web/files access, [DAVx5](https://github.com/bitfireAT/davx5-ose) for calendar/contacts, and [floccus](https://github.com/floccusaddon/floccus) for bookmarks |
| Immich | Android photo/video uploads through the private HTTPS URL |
| Syncthing | Automatic encrypted Aegis backups from my phone |
| Vaultwarden | Bitwarden clients through private HTTPS |
| Joplin Server | Joplin clients for class, personal, and professional Markdown notes; Nextcloud is no longer the sync target |
| Actual Budget | [Actual-Android](https://github.com/AldogPlays/Actual-Android), the Android client I built for my own budget server |
| Audiobookshelf | [Lissen](https://github.com/GrakovNe/lissen-android) on Android; purchased audiobooks prepared with OpenAudible |
| Navidrome | [Navic](https://github.com/ssalggnikool/Navic) on Android |
| Jellyfin | TV and laptop playback; Seerr requests on TV, laptop, and phone |
| LubeLogger | [LubeLogger-Android](https://github.com/AldogPlays/LubeLogger-Android), the client I built for my own server |

I use these mobile clients on GrapheneOS/Android. I've verified Immich, Bitwarden, and DAVx5 through the private HTTPS names.

Actual Budget's [bank-sync script](../actual-budget/scripts/actual-bank-sync.sh) reads externally supplied credentials and runs daily at midnight as root. I haven't verified Fidelity/SimpleFIN compatibility.

## Media storage

I keep media together under `/mnt/tank/data/media`. Audiobookshelf keeps its old container path because its library references depend on it; changing that path can break the library. It does not depend on the retired host dataset.

<details>
<summary>Media mounts and hardlinks</summary>

These host paths are beneath `/mnt/tank`:

| Host source | Container use |
| --- | --- |
| `data/media/audiobooks` | Audiobookshelf's preserved library destination `/mnt/tank/Apps/audiobookshelf/audiobooks` |
| `data/media/music` | Navidrome `/music`, read-only |
| `data/media/music/Downtify` | Downtify `/downloads`, writable; ordinary folder in the existing media dataset |
| `data/media` | Jellyfin `/media`, read-only |
| `data/media/torrents` | qBittorrent `/data/torrents` |

Audiobookshelf's internal path is intentional: changing it can invalidate stored library references. It does not depend on the retired host dataset. See [the migration](migrations.md#audiobookshelf-preserve-the-container-path).

I keep the media directories on one ZFS filesystem so downloads and library entries can share file data through hardlinks. qBittorrent mounts only the torrents directory. Sonarr and Radarr mount the media dataset at `/data`, keeping import sources and destinations under the same mount. Read-only overlays protect my audio libraries from Sonarr/Radarr, and Bazarr mounts only movies and TV.

I verified this with Elf: its torrent and library paths both had device `85`, inode `2593`, and two links. They share one copy of the video's data. Removing the download-side link leaves the library file intact, but does not reclaim that video's space while the library link remains. This existing download sits directly under `torrents/`; my category paths for new downloads are `torrents/movies` and `torrents/tv`. I still need to check a TV import the same way.

</details>

## qBittorrent and VPN behavior

qBittorrent sends downloads through Gluetun and PIA. This is separate from the WireGuard connection I use to access the lab remotely. The forwarding callbacks depend on localhost authentication bypass; LAN authentication needs to stay enabled, and replacement callbacks need testing before changing loopback authentication.

<details>
<summary>VPN ports, callbacks, and checks</summary>

### Ports and interfaces

qBittorrent shares Gluetun's network namespace: both containers use the same network interfaces and loopback address. Gluetun publishes the Web UI, permits its input port, and obtains a separate torrent listening port through PIA. The Web UI port and the dynamic torrent port serve different purposes.

### Port-forwarding callbacks

When VPN port forwarding starts or stops, Gluetun runs callbacks (the up/down hooks). These call qBittorrent's loopback API, selecting the VPN interface on startup and loopback on teardown. They rely on localhost authentication bypass in the shared namespace. Preserve LAN authentication, and test replacement callbacks before changing loopback authentication.

I prepared a supervised recovery helper on November 30 after finding qBittorrent bound to `lo`. It checks Gluetun health and the assigned port every 30 seconds, then restores `tun0` and the matching listening port if needed. The helper runs as the existing `abc` user (`568:568`) inside qBittorrent, with read-only scripts and access to a directory containing only the forwarded port. Gluetun retains its firewall and immediate up/down callbacks. On December 2, I confirmed the helper mount and localhost API access, but PIA port forwarding failed on a certificate-name mismatch and the shared port file stayed empty. I added a 480-hour server-list refresh interval to Compose. The updater completed without a reported error, and I reported recovery working after the refresh/reapply procedure. I still need to verify automatic recovery through a subsequent restart. My [recovery runbook](operations.md#qbittorrent-vpn-recovery) covers the initial refresh, deployment, checks, and rollback.

### Verification after changes

Migration checks verified VPN egress, a listening port matching PIA's assignment, and `tun0` selected. After relevant changes, also test downloads, seeding, and forwarding recovery. Check qBittorrent's actual save paths and categories alongside the Compose mounts, and preserve Gluetun/PIA forwarding and isolation. A former outbound-subnet exception was removed; new exceptions need a specific, tested purpose.

Compose environment changes take effect when TrueNAS recreates the app. Coordinate qBittorrent and Gluetun because they share the namespace, and allow for interrupted downloads. This outbound VPN is separate from [WireGuard remote access](networking.md#local-and-remote-service-access).

</details>

## Configuration and maintenance

I keep app state and secrets outside Git. The [media mounts](#media-storage) and [VPN details](#qbittorrent-and-vpn-behavior) are above. Credential values, private keys, and environment dumps stay out of documentation and diagnostic output.

<details>
<summary>Dependencies and configuration notes</summary>

| Service | State and dependencies |
| --- | --- |
| [Nextcloud](../nextcloud/compose.yaml) | PostgreSQL 17, Valkey, cron, and a [custom FFmpeg image](../nextcloud/Dockerfile); user files in `data/files` |
| [Immich](../immich/compose.yaml) | PostgreSQL/VectorChord, Valkey, and OpenVINO machine learning; media in `data/photos` |
| [Vaultwarden](../vaultwarden/compose.yaml) | PostgreSQL and persistent vault data |
| [Joplin Server](../joplin/compose.yaml) | PostgreSQL; Joplin clients sync here |
| [Actual Budget](../actual-budget/compose.yaml) | Persistent application state and a scheduled bank-sync job |
| [LubeLogger](../lubelogger/compose.yaml) | PostgreSQL, application files, and data-protection keys |
| [Arr](../arr/compose.yaml) | Eight services, seven persistent appdata locations; FlareSolverr is disposable, and Cleanuparr uses APIs without a media mount |
| [Jellyfin](../jellyfin/compose.yaml) | Application state and read-only shared media |
| [Audiobookshelf](../audiobookshelf/compose.yaml) | Configuration/metadata and shared audiobooks |
| [Navidrome](../navidrome/compose.yaml) | Application state and read-only shared music |
| [Downtify](../downtify/compose.yaml) | SQLite/settings in the `appdata/downtify` dataset, mounted at `/data`; downloads in shared music |
| [Crafty 4](../crafty-4/compose.yaml) | Configuration, servers, imports, logs, and backups in appdata |
| [Syncthing](../syncthing/compose.yaml) | State in `appdata/syncthing`; backups in `backups/aegis` |
| [Caddy](../caddy/compose.yaml) | Persistent CA/runtime state and the repository Caddyfile |
| [code-server](../code-server/compose.yaml) | Persistent editor state; repository mounted at `/workspace` |
| [qBittorrent + Gluetun](../qbittorrent/compose.yaml) | Shared network namespace, VPN port forwarding, and torrent storage |

### State and external configuration

Application state lives outside Git in the [storage layout](infrastructure.md#storage-layout). Paths such as `data/files` in the tables are relative to the TrueNAS host's `/mnt/tank`; they are not repository directories.

Compose files reference external environment/secret files or mounted configuration. Start with the relevant stack to identify its required settings; inspect values locally only when needed. Keep credential values, private keys, and environment dumps out of documentation and diagnostic output.

### Check the running application

I check runtime settings as well as Compose because public URLs, listen ports, proxy trust, and authentication can depend on both. The repository records my intended deployment, so I verify the running app before changing it. I don't publish host ports for PostgreSQL or cache services in these stacks.

Nextcloud's cron service shares the application's HTML/data mounts. If I move it, I need to keep the files and database consistent with each other. I left comments about the completed migration in the source.

</details>
