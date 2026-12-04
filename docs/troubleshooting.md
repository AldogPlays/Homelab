# Troubleshooting

> [Homelab](../README.md)

These are problems I ran into while setting up and migrating the lab, along with the checks I used. Check which shell a command belongs in and confirm the current container names before using it.

> [!NOTE]
> These notes include past incidents and explicitly marked unresolved checks. I've kept the uncertain causes and missing details explicit.

## Caddy route present on host but missing in container

Jellyfin worked through its HTTP port, but I got `SSL_ERROR_INTERNAL_ERROR_ALERT` over private HTTPS. I got an unchanged-configuration message from Caddy on reload even though my editor showed the new route.

The host and editor had the route, but the container did not. A stale file bind after an editor save was a suspected cause, not a proven one. HTTPS was restored, but I didn't record the exact fix. Preserve Caddy's existing data, configuration, and CA state; only the public root certificate belongs on clients.

<details>
<summary>Compare the files and validate Caddy</summary>

### Compare the three file views

Compare the file in all three contexts:

```bash
# TrueNAS host
sudo rg -n 'jellyfin.home.arpa' /mnt/tank/stacks/caddy/Caddyfile

# code-server terminal
rg -n 'jellyfin.home.arpa' /workspace/caddy/Caddyfile

# TrueNAS host, reading the container's view
sudo docker exec ix-caddy-caddy-1 \
  grep -n 'jellyfin.home.arpa' /etc/caddy/Caddyfile
```

Use `grep -n` on the host/editor if `rg` is unavailable.

### Interpret the result

During the incident, the host and editor contained the route while the container did not. Caddy was bound to an individual file, as it remains in the [Compose definition](../caddy/compose.yaml).

An editor save that replaces the host file may leave the single-file bind attached to old contents. That was the suspected cause here, but it was not proven. HTTPS was restored; the exact fix is not documented. Check host and container contents before choosing a remedy, and preserve Caddy's data and configuration.

### Validate the container's configuration

For a recurrence, establish which file Caddy can actually see before changing certificates or backend ports. Read-only validation on TrueNAS:

```bash
sudo docker exec ix-caddy-caddy-1 \
  caddy validate --config /etc/caddy/Caddyfile
```

A successful syntax check does not prove the file contains the intended route. Preserve Caddy's existing CA state; only the public root certificate belongs on clients.

</details>

## Nextcloud untrusted domain

After I changed the LAN address, Nextcloud showed **Access through untrusted domain** at `http://10.10.10.10:30027`. On November 3, I fixed it by updating the allowed hosts and CLI URL.

<details>
<summary>The settings I changed and how I check them</summary>

| Runtime setting | Value I set |
| --- | --- |
| `trusted_domains` | `nextcloud.home.arpa`, `10.10.10.10:30027` |
| `overwrite.cli.url` | `https://nextcloud.home.arpa` |

These settings live in Nextcloud's persistent configuration. Inspect them on the **TrueNAS host**:

```bash
sudo docker exec -u www-data ix-nextcloud-nextcloud-1 \
  php /var/www/html/occ status

sudo docker exec -u www-data ix-nextcloud-nextcloud-1 \
  php /var/www/html/occ config:system:get trusted_domains

sudo docker exec -u www-data ix-nextcloud-nextcloud-1 \
  php /var/www/html/occ config:system:get overwrite.cli.url
```

I checked Nextcloud `35.0.2`: it was installed, maintenance mode was off, and no database upgrade was needed. I could then open my authenticated dashboard at the direct IP. That HTTP check didn’t test DNS, TLS, or the proxy; I checked private HTTPS access from my phone separately in my [network notes](networking.md#local-and-remote-service-access).

</details>

## Interrupted media copy

My browser shell timed out during the Audiobookshelf move, leaving an incomplete destination and no `rsync` process running. I resumed it with an incremental `rsync` and compared the copied app state afterward.

For a long transfer, run it in a persistent session and verify that the transfer itself is inside that session. After a disconnect, inspect the process and destination before launching another copy. A final incremental run can transfer only a small fraction of the total library; its percentage is not a complete migration check.

Preserve application-referenced container paths while changing host storage. Audiobookshelf's old-looking internal library path is deliberate; see [the migration details](migrations.md#audiobookshelf-preserve-the-container-path).

## Storage permissions

UID and GID are the numeric user and group IDs used for filesystem access. These are the identities I used:

<details>
<summary>Service identities</summary>

| Service | UID:GID |
| --- | --- |
| code-server editor | `3000:3001` |
| Several applications | `568:568` |
| PostgreSQL | `999:999` |
| Crafty | `1000:1000` |
| Joplin Server | `1001:1001` |

</details>


Check the current Compose source and running identity rather than applying one ownership rule to all appdata.

POSIX ownership and mode output alone did not explain all effective access because datasets could have ACLs. Check access as the application's actual identity, including relevant supplementary groups. A successful test on a directory establishes only that directory's access, not every nested file's permissions.

A qBittorrent migration issue combined an incorrect save path with insufficient directory access. Both needed correction. Check the host-to-container mapping, application save path, and service-user access together.

## Dataset creation reports an existing path

During Cleanuparr setup, TrueNAS rejected creation of `tank/appdata/cleanuparr` because `/mnt/tank/appdata/cleanuparr` already existed, although no Cleanuparr child appeared in the Datasets list. An ordinary directory can occupy the proposed mountpoint without being a separate ZFS dataset.

Check metadata on the **TrueNAS host**:

```bash
sudo zfs list -r -t filesystem -o name,mountpoint tank/appdata
sudo stat -c '%u:%g %a %n' /mnt/tank/appdata/cleanuparr
```

The dataset listing establishes filesystem boundaries; `stat` alone only establishes that the path exists and reports basic permissions. If the path is already a dataset mountpoint, inspect that dataset before changing storage.

The chosen migration preserved the old ordinary directory at `/mnt/tank/appdata/cleanuparr-retired`, then created the dedicated dataset through **Datasets → tank/appdata → Add Dataset**, using the Apps preset and access for `apps:apps` (`568:568`). Any such move needs the affected service stopped, the containing dataset protected, and an unused preservation path. Do not delete the old directory to clear the error or repeat the move against the now-active storage. See the [current layout and verification commands](operations.md#storage-and-deployment).

## Cleanuparr issues strikes but removes nothing

First inspect the newest events. Entries marked **Dry Run** are simulated. In the November 29 session, simulated state was purged when leaving Dry Run, and the next queue check gave all five affected downloads their first live strike. Historical dry-run messages can remain in the log view.

Check the saved rule in **Queue Cleaner**, including its threshold and the matching download type. The intended setup uses 24 strikes with five-minute checks. A first strike does not mean the removal threshold has been reached; inspect the live count and whether progress is resetting it. The exact saved limits were not visible in the screenshots.

After removal, check **Seeker → Search Enabled**, Cleanuparr events, and Sonarr/Radarr's queue and history for the replacement search and its result. A scheduled job or search request does not prove a new release was grabbed. Leave the existing quality policy in place while diagnosing availability. The [operations notes](operations.md#cleanuparr-stalled-downloads) distinguish observed behavior from intended settings.

If multiple downloads stall together, check qBittorrent's VPN and tracker connectivity too. Cleanuparr's direct internet access is separate from Gluetun/PIA.

## qBittorrent stuck on loopback

On November 30, I found qBittorrent's network interface set to `lo` while downloads were stuck fetching metadata and DHT showed zero nodes. I changed it to `tun0`. The Compose down callback deliberately selects loopback when forwarding stops; a missed up callback can leave that setting in place. I have not established whether a missed callback caused this incident or confirmed the listening port after the manual change.

On December 2, a restart left the network interface on loopback again (reported as `lo0`). I later confirmed the helper mount and localhost API HTTP 200, but the shared port file was zero bytes. Gluetun connected the OpenVPN tunnel, then failed certificate verification against PIA's forwarding API: the presented server name ended in `-2a`, while the expected name ended in `-0a`. Forwarding never published a valid assignment, so the helper had no port to apply. This forwarding failure is distinct from the earlier suspected missed callback.

I follow the [PIA server-refresh and recovery procedure](operations.md#pia-certificate-mismatch-and-empty-port-file): refresh the catalogue inside the **gluetun container**, then reapply the complete TrueNAS app. The repository requests periodic server updates every 480 hours. On December 2, the updater completed without a reported error, and I reported that the setup looked good after the refresh/reapply procedure. A subsequent restart recovery check remains pending. If a refreshed connection has the same mismatch, I review the selected PIA endpoint and try a different region. I preserve certificate verification and never treat a historical cached port as a current assignment.

I check that Gluetun is healthy, qBittorrent uses `tun0`, its listening port matches the nonempty shared file, and localhost API authentication bypass remains enabled. Changing the interface alone does not establish that the forwarded port is correct. A firewalled indicator alone does not establish that the VPN is down. I run `/gluetun-entrypoint healthcheck` only in Gluetun; from qBittorrent I use the shared loopback HTTP health endpoint in the runbook. Hiding a missing-executable error would otherwise look like an unhealthy VPN.

## Download client removes completed downloads

On November 29, both Sonarr and Radarr warned that qBittorrent could remove completed downloads before import. A correction has not been confirmed.

In **qBittorrent → Settings → BitTorrent → Seeding Limits**, the intended action is **Stop torrent**. Leave **Remove Completed** enabled in Sonarr/Radarr so their completed-download handling can remove torrents after import and the required seeding. The intended global seeding time is `1440` minutes; individual torrent limits and indexer seeding requirements also need consideration.

Refresh the media managers' health checks and observe an actual import/seeding/removal cycle. Cleanuparr's stalled-download policy does not resolve this completed-download warning.

## Indexers unavailable

The November 29 Sonarr and Radarr System pages reported these Prowlarr indexers unavailable for more than six hours: `1337x`, `ExtraTorrent.st`, `kickasstorrents.to`, `kickasstorrents.ws`, `TorrentByte`, and `Uindex`. No successful retest or repair has been confirmed.

Test the affected indexers in Prowlarr and use each current failure to identify the next step: connectivity, credentials, rate limits, or a browser challenge require different fixes. For challenge errors, check the [FlareSolverr proxy and tag configuration](operations.md#flaresolverr-for-challenged-indexers). FlareSolverr's health does not prove an indexer works.

After testing, verify that Sonarr/Radarr can search through working indexers and find an eligible alternative. Cleanuparr can request a replacement but cannot guarantee one exists. Keep API keys, credentials, and full runtime logs out of the repository.
