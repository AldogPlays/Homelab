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
| Notes and budgeting | Joplin Server for notes synchronization; Actual Budget with SimpleFIN imports |
| Media | Jellyfin for movies and TV; Audiobookshelf for purchased audiobooks; Navidrome for music |
| Personal projects | Crafty 4 for Minecraft; LubeLogger for truck maintenance, modifications, and fuel |
| Supporting services | Caddy, code-server, and qBittorrent with Gluetun/PIA |

In my [service guide](docs/services.md), I describe the dependencies and clients for my 15 Compose stacks. I've deployed PufferPanel 3 and have the web panel working; game-server setup is next. I use the [media-automation stack](docs/services.md#media-automation) for movie/TV requests, downloads, and subtitles, with Jellyfin for playback. In my [setup notes](docs/operations.md#media-stack-setup), I record its connections, quality profiles, and remaining checks. I explain my hardware reuse, storage design, and subscription choices in [decisions and lessons](docs/decisions-and-lessons.md).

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
