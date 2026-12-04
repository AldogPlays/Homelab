# Homelab

I run my personal cloud on a repurposed gaming PC with [TrueNAS](https://www.truenas.com/truenas-community-edition/). It holds my photos, files, notes, passwords, and media. A second PC, Prometheus, is my remote gaming server using Apollo and Steam Big Picture.

I started this to replace recurring subscriptions and have more control over my data. These are my notes on what I run, how it works, and what I learned setting it up. The app configurations are here too; my data and credentials stay outside Git.

## Architecture

```mermaid
flowchart LR
    Devices["Personal devices"] --- Router["Hermes<br/>Router"]
    Router --- NAS["TrueNAS<br/>Apps and storage"]
    Router --- Gaming["Prometheus<br/>Apollo + Steam Big Picture"]

    classDef host fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e
    classDef router fill:#dcfce7,stroke:#16a34a,color:#14532d
    class NAS,Gaming host
    class Router router
```

I use Hermes to connect the lab, TrueNAS for apps and storage, and [Prometheus](docs/infrastructure.md#prometheus) for remote gaming with Apollo and Steam Big Picture. The [networking guide](docs/networking.md) explains network separation and local/remote access.

## What I run

| Area | Services |
| --- | --- |
| Personal cloud | Nextcloud for files, calendar, contacts, and bookmarks; Immich for photos and videos; Vaultwarden for passwords |
| File synchronization | Syncthing for offline-first Office and Creative folders and automatic encrypted Aegis backups |
| Notes and budgeting | Joplin Server for notes synchronization; Actual Budget with SimpleFIN imports |
| Media | Jellyfin for movies and TV; Audiobookshelf for purchased audiobooks; Navidrome for music |
| Media automation | Sonarr for TV; Radarr for movies; Seerr for requests; Prowlarr for indexers; FlareSolverr for indexer challenges; Bazarr for subtitles; Profilarr for quality profiles; Cleanuparr for stalled-download cleanup and replacement searches |
| Downloads | qBittorrent with Gluetun/PIA; Downtify for music downloads into Navidrome's library |
| Gaming | Crafty 4 for Minecraft; Apollo and Steam Big Picture on Prometheus for remote gaming |
| Personal projects | LubeLogger for truck maintenance, modifications, and fuel |
| Networking | OpenWrt on Hermes for routing and local DNS; WireGuard for remote access |
| Supporting services | Caddy for private HTTPS; code-server for editing and Git; PostgreSQL and Valkey for app databases and caches |

I cover the apps, dependencies, and clients in my [service guide](docs/services.md), and the hardware, storage, and network in [infrastructure](docs/infrastructure.md) and [networking](docs/networking.md). My [operations notes](docs/operations.md) cover setup and maintenance. I keep the reasoning behind the setup and what I've learned in [decisions and lessons](docs/decisions-and-lessons.md).

Cleanuparr returned to the Arr stack on November 29, 2026. By November 30, I had observed removals, replacement searches, and a replacement episode imported into Sonarr. My [current setup and remaining checks](docs/operations.md#cleanuparr-stalled-downloads) track the indexer and completed-download warnings. On December 2, I confirmed the [qBittorrent recovery helper](docs/operations.md#qbittorrent-vpn-recovery) was mounted and its API reachable, but a PIA certificate-name mismatch prevented port forwarding. The server updater completed without a reported error, and I reported that the setup looked good after the refresh/reapply procedure. The configuration includes periodic updates and automatic port synchronization; recovery through a subsequent restart still needs verification.

I keep local copies of Office and Creative on my devices and sync changes through Syncthing over the LAN or WireGuard. My Nextcloud external storage integration uses read-only Office and Creative mounts, shared with cron. I keep automatic encrypted Aegis backups isolated from Nextcloud, with Syncthing versioning and daily ZFS snapshots retained for one month.

## Documentation

My notes cover the setup, maintenance, and the changes I made along the way.

- Setup: [Infrastructure](docs/infrastructure.md), [networking](docs/networking.md), and [services](docs/services.md).
- Maintenance: [Operations](docs/operations.md), [troubleshooting](docs/troubleshooting.md), [backups](docs/backups.md), and [database recovery](docs/postgres-recovery.md).
- Background: [Decisions and lessons](docs/decisions-and-lessons.md) and [migration history](docs/migrations.md).

## Hardware gallery

Click a photo to view it larger.

<table>
  <tr>
    <td width="33%" valign="top">
      <a href="assets/photos/gaming-pc-before-truenas.jpg">
        <img src="assets/photos/gaming-pc-before-truenas.jpg" alt="Original gaming PC with its discrete GPU installed" width="240">
      </a><br>
      <strong>The starting point</strong><br>
      Gaming PC before the TrueNAS conversion.
    </td>
    <td width="33%" valign="top">
      <a href="assets/photos/wd-red-plus-6tb-pair.jpg">
        <img src="assets/photos/wd-red-plus-6tb-pair.jpg" alt="Two boxed WD Red Plus 6 TB hard drives" width="240">
      </a><br>
      <strong>Mirrored storage</strong><br>
      Two 6 TB WD Red Plus data drives.
    </td>
    <td width="33%" valign="top">
      <a href="assets/photos/case-during-conversion.jpg">
        <img src="assets/photos/case-during-conversion.jpg" alt="Disassembled NZXT H710 case during conversion" width="240">
      </a><br>
      <strong>The conversion</strong><br>
      Case disassembled for the upgrades.
    </td>
  </tr>
</table>
