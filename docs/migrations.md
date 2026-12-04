# Migration history

> [Homelab](../README.md)

In late October and early November 2026, I moved the lab from application-specific storage under `tank/Apps` to Git-managed Compose definitions, separate application state, and shared user-data datasets. TrueNAS continued to manage the application lifecycle.

These notes cover completed moves and the explicitly marked retirement work still in progress. The [hardware](infrastructure.md), [network](networking.md), and [service notes](services.md) describe the current setup. Some November 5 UTC timestamps fall on November 4 in Pacific time.

## Milestones

| Period | Change |
| --- | --- |
| Late October–early November 2026 | Moved apps to Git-managed definitions and separated state from user data |
| November 3 | Deleted the legacy `tank/Apps` dataset after dependency checks |
| Early November | Replaced the eero with Hermes and moved Prometheus from Windows to Ubuntu |
| November 4–5 | Added snapshot policies and daily PostgreSQL backup/retention jobs |
| November 6–7 | Removed Open WebUI, LiteLLM, and SearXNG from TrueNAS and the repository; DNS/proxy cleanup remained to be confirmed |
| November 8 | Completed core Arr setup with Sonarr/Radarr, Seerr, Prowlarr, FlareSolverr, Bazarr, and Profilarr |
| November 13 | I now use Prometheus for remote gaming with Apollo and Steam Big Picture |
| November 23 | Deployed Downtify for music acquisition into the shared music library |
| November 25 | Removed PufferPanel's repository stack and route; runtime retirement remains unverified |
| November 29 | Reintroduced Cleanuparr into Arr; private HTTPS and live strikes verified, replacement cycle still pending |
| December 2 | Identified PIA forwarding certificate mismatch; server updater completed and recovery was reported working after refresh/reapply, with a subsequent restart check pending |

## Deployment and storage refactor

I separated the versioned definitions, app state, and user data. That [storage layout](infrastructure.md#storage-layout) is still what I use.

I deployed the apps through TrueNAS **Install via YAML**, loading their Compose files from the repository. I could edit and version the configuration while keeping deployment and app management in TrueNAS. Each app directory stayed at the repository root because another `stacks/` directory inside the repo would have changed the existing include paths.

I gave code-server a dedicated editor identity instead of the NAS administrator's identity and checked workspace access with write tests. The other apps kept their own service identities. I did not apply one ownership rule to the whole tree.

## Application moves

I kept the app data I needed and deliberately started fresh where I didn't need the old state. Some moves also needed path, port, or permission fixes. The details below record what I kept, what I discarded, and what I actually checked.

<details>
<summary>Application-by-application migration details</summary>

| Application | Approach | Outcome |
| --- | --- | --- |
| SearXNG | Fresh installation during the storage refactor | Subsequently removed during local-AI retirement |
| qBittorrent | Fresh torrent state and settings, retaining Gluetun/PIA and dynamic port forwarding | Matching VPN egress, forwarded listening port, VPN interface, and scoped storage access verified; save path corrected |
| Actual Budget | Stopped the old app, copied its state, compared source and destination, checked service-user access | Existing budget worked in the replacement |
| Audiobookshelf | Moved books to shared media and copied configuration/metadata | Existing library, artwork, and playback history visible |
| Navidrome | Moved music to shared media and copied application state | Replacement working with read-only music access |
| Jellyfin | Fresh installation, deliberately omitting old users, libraries, settings, and history | First-run setup completed; direct HTTP and later private HTTPS worked |
| Crafty 4 | Retained server content; deliberately omitted old backups | Replacement server storage present; old backups were not transferred |
| Nextcloud, Immich, Vaultwarden, Joplin, LubeLogger | Moved to the new application/user-data layout | Host mounts pointed to the new paths and all apps remained running after legacy storage retirement |

### Audiobookshelf: preserve the container path

I moved the host storage while keeping the application's stored library path valid.

Audiobookshelf's database already referred to its original library path. I changed the host source while keeping the container destination:

```text
Host source:           /mnt/tank/data/media/audiobooks
Container destination: /mnt/tank/Apps/audiobookshelf/audiobooks
```

The old-looking destination is intentional and remains in the [Compose source](../audiobookshelf/compose.yaml). It does not mount the retired host `tank/Apps` dataset. Changing that destination would require coordinating Audiobookshelf's stored library references.

The initial media transfer stopped when the browser shell timed out. Inspection showed no remaining `rsync` process and an incomplete destination. An incremental copy resumed the transfer, followed by state comparisons and access checks. Its progress percentage described that incremental run, not the completeness of the entire migration.

### Navidrome: distinguish host and application ports

Navidrome's external port stayed `30043`, while its internal listening port changed from the old `30043` setting to `4533`. The replacement mapped `10.10.10.10:30043` to container port `4533` and mounted music read-only at `/music`.

### qBittorrent: validate each part of the workflow

My early network checks confirmed VPN egress and a PIA-assigned port, but the forwarding callback returned `403 Forbidden`. A later check showed the listening port matching PIA's forwarded port, with qBittorrent bound to `tun0`. Localhost authentication bypass was enabled at that point for callbacks in the shared network namespace.

The storage checks found two separate problems: the default save path still pointed to `/downloads`, while the actual mount was `/data/torrents`, and UID `568` could not write to the torrent directory. A nonrecursive ownership correction on the specific empty torrent directories and a Web UI save-path correction resolved both issues.

Those checks covered routing, forwarding, and storage access. They did not establish download/seeding or VPN-recovery behavior; those require their own tests after relevant changes.

### Nextcloud: repair URLs after the network change

Direct access on the new LAN initially produced an untrusted-domain error. Updating allowed hosts and the CLI URL for the new address and private HTTPS name restored access to the authenticated dashboard.

The verified allowed hosts were `nextcloud.home.arpa` and `10.10.10.10:30027`, with `overwrite.cli.url` set to `https://nextcloud.home.arpa`. The former LAN and Tailscale entries were removed. [Troubleshooting](troubleshooting.md#nextcloud-untrusted-domain) records the checks and the distinction between direct-HTTP and later HTTPS evidence.

DAVx5 setup was also resolved. It now works on my phone through the private HTTPS URL; the precise authorization fix and contact-group setting are not documented.

</details>

## Private HTTPS

Caddy's internal CA provided private HTTPS, with local DNS names standardized on application names such as `actual-budget.home.arpa` and `navidrome.home.arpa`. Purpose-based labels such as Budget and Music were used for bookmarks. Earlier aliases such as `code.home.arpa` and `search.home.arpa` were superseded.

Jellyfin exposed a useful troubleshooting case: direct HTTP worked, but HTTPS failed during the TLS handshake. The host's Caddyfile contained the route while the container's file did not. A stale single-file bind mount after an editor save was suspected, but the mechanism was not proven. HTTPS was restored; the exact fix is not documented. See [operations](troubleshooting.md#caddy-route-present-on-host-but-missing-in-container) for the diagnostic sequence.

## Retiring legacy storage

On November 3, I retired the legacy `tank/Apps` dataset after the app moves. Before deleting it, I checked:

- Host bind sources for both running and stopped containers.
- TrueNAS shares, cron jobs, rsync/cloud-sync/replication/snapshot tasks, and startup scripts that referenced the old path.
- Textual references in the Compose repository.
- Explicit decisions to discard old Jellyfin media and old Crafty backups.

The remaining Compose reference was Audiobookshelf's container destination, not a host dependency. I checked `zfs list tank/Apps` afterward and got “dataset does not exist.” All 14 installed apps were still `RUNNING` in my middleware query.

Some reclaimed space had been retained by legacy snapshots, explaining why ZFS `USED` figures had exceeded file-level `du` totals. File-level deletion and pool-level space reclamation were separate checks.

Right after the cleanup, I checked `zpool list tank`: the `5.45T` pool was `ONLINE`, with `978G` allocated and `4.50T` free. I also checked that the old dataset was gone and the apps were still running.

## Networking and service changes

I replaced the eero with Hermes, the Flint 2 running OpenWrt, set up the trusted, IoT, and guest networks, and switched remote access to WireGuard. I no longer use Tailscale, AdGuard Home, File Browser, or Jackett. FlareSolverr was retired from the earlier setup and reintroduced as an internal Prowlarr helper in the November 8 Arr setup.

I moved Joplin sync from Nextcloud to Joplin Server and verified Immich, Bitwarden, and DAVx5 over private HTTPS on my phone. The [network notes](networking.md) have the current connection details.

## Prometheus: move to Ubuntu

I moved Prometheus from Windows to bare-metal Ubuntu Server in early November 2026. I mounted a dedicated ext4 logical volume (LV) at `/srv/ai` for model and runtime data.

<details>
<summary>CPU threads and Ethernet fixes</summary>

### CPU threads

Simultaneous multithreading (SMT) lets a CPU core expose more than one hardware thread. I initially saw only eight threads in Linux and SMT set to `notsupported`, despite no explicit `nosmt` kernel option. After a BIOS change, I had eight cores / sixteen threads and SMT `on`. I suspected Gigabyte X3D Turbo Mode, but didn’t isolate the responsible setting.

### Ethernet and routing

Ethernet initially had link without IPv4 DHCP configured in Netplan. Enabling DHCP and moving the reserved address to Ethernet restored access. Route metrics were then adjusted to prefer Ethernet while retaining Wi-Fi fallback.

I removed the AI serving configuration and benchmark pages during the retirement below. I now use Prometheus for remote gaming with Apollo and Steam Big Picture, but I haven't recorded the current OS or partition layout.

</details>

## Local AI retirement

I wanted local AI to replace my everyday assistant for assignments and other work. Long waits for answers and unreliable tool execution made the setup unsuitable for that job. I decided to retire it and use Prometheus for [game streaming](infrastructure.md#prometheus), keeping my existing desk setup.

I removed Open WebUI, LiteLLM, and SearXNG through TrueNAS app management, then removed their repository directories and Caddy site blocks. The dedicated AI setup and benchmark pages are also removed. At that point, the remaining service inventory contained 13 Compose stacks.

<details>
<summary>Runtime cleanup still pending</summary>

I removed the three apps from TrueNAS. I still need to confirm their retired proxy endpoints are no longer served and their old DNS entries are gone from Hermes. The November 29 Datasets view still listed `open-webui`, `litellm`, and `searxng` under appdata; their contents and snapshots were not inspected. I now use Prometheus for gaming, but I haven't recorded what happened to its old AI data.

| Location | Remaining work |
| --- | --- |
| Caddy | Confirm the retired endpoints are no longer served; validate any further changes and preserve the existing CA and other routes |
| Hermes | Remove the retired `open-webui.home.arpa`, `litellm.home.arpa`, and `searxng.home.arpa` host entries if explicitly configured; preserve other aliases and the TrueNAS/Prometheus reservations |
| TrueNAS storage | Appdata datasets `open-webui`, `litellm`, and `searxng` were still present on November 29; review retention of their data and snapshots separately |
| Prometheus startup | I still need to record whether I removed the old `strata-compose.service`, Strata, and `cpu-llm` deployments or replaced the OS |
| Prometheus storage | I still need to record what I kept or removed from `/srv/ai/strata` and `/srv/ai/cpu-llm` |

The removed TrueNAS apps used includes pointing to repository Compose files that no longer exist. I keep stored chats, uploaded files, databases, keys, and model files outside Git, so I need to check their retention or deletion on the hosts.

</details>

## Recovery work after migration

On November 4, I enabled ten periodic snapshot tasks and saw the first hourly snapshots. I then added PostgreSQL-native logical backups for Nextcloud, Immich, Vaultwarden, Joplin, and LubeLogger. A manual run produced all five sets successfully, and I configured the backup and retention cron jobs afterward.

I put off the temporary restore-test app and offsite work. These protect data locally on `tank`. I haven't configured email alerts, made an offsite copy, or completed a full restore test. My [backup notes](backups.md) have the coverage, schedules, and verification steps.

## PufferPanel retirement

I removed the PufferPanel Compose stack and Caddy route from this repository on November 25, 2026. This repository change does not stop the TrueNAS app or its game containers, reload Caddy, or remove any DNS entries. Runtime removal remains unverified; the old app include points to a Compose file that is no longer in this repository.

I have not deleted `/mnt/tank/appdata/pufferpanel`, `/mnt/tank/data/games/pufferpanel`, `/mnt/tank/backups/pufferpanel`, or their snapshots. The November 29 Datasets view still showed PufferPanel appdata; the other locations and runtime state were not checked then. The saved-world mount used `data/games/pufferpanel/39ba1262/Saved`. I still need to confirm runtime retirement and decide what data to retain. The retired panel used `pufferpanel.home.arpa`, web port TCP `30080`, and SFTP port TCP `5657`.

## Cleanuparr reintroduction

On November 29, 2026, I brought Cleanuparr back into the existing Arr app to replace downloads stuck in stalled or metadata states. Homepage remains retired. The service uses version `2.11.3`, a manifest digest pin, and UID/GID `568:568`; its private HTTPS route is `cleanuparr.home.arpa`.

I chose a dedicated `tank/appdata/cleanuparr` dataset. The retained ordinary directory at the same mountpoint initially blocked dataset creation. The setup procedure preserved it as `/mnt/tank/appdata/cleanuparr-retired`, then created the new dataset with the Apps preset and mounted its root at `/config`. I reported setup complete; the post-creation ZFS listing and archive check have not been recorded. The [current runbook](operations.md#cleanuparr-stalled-downloads) contains maintenance checks rather than instructions to repeat that move.

I added Sonarr, Radarr, and qBittorrent, reviewed dry-run activity, then disabled Dry Run. The screenshots show the private UI working and five downloads receiving live strikes after simulated state was cleared. Queue Cleaner and Seeker were scheduled every five minutes during that setup. By November 30, I observed 10 removals, 10 completed replacement searches, and a replacement for On the Roam S01E03 downloaded and imported into Sonarr. I still need to inspect blocklist entries, verify proactive-search operation after enabling it, and test restart persistence and backup recovery.
