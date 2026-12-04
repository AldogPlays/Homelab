# Infrastructure

> [Homelab](../README.md)

I use TrueNAS for applications and storage, and Hermes, a GL.iNet Flint 2 running OpenWrt, as the main router. I use Prometheus for remote gaming through Apollo and Steam Big Picture.

The hardware and storage details are below. My [network notes](networking.md) cover addresses and access, and [operations](operations.md) has the commands I use to inspect the setup.

## TrueNAS application and storage host

My former NZXT BLD gaming PC runs TrueNAS Community Edition. The last documented OS release is TrueNAS SCALE 25.10.4.

<details>
<summary>TrueNAS hardware</summary>

| Component | Hardware |
| --- | --- |
| CPU | Intel Core i7-9700K, 8 cores, 3.6 GHz base |
| Motherboard | Gigabyte Z390 AORUS PRO WIFI |
| Memory | 32 GB G.SKILL TridentZ RGB DDR4-3200, four 8 GB sticks |
| Boot drive | Intel 665p 1 TB SSD |
| Data drives | Two WD Red Plus 6 TB HDDs in mirrored pool `tank` |
| Added network adapter | Realtek 2.5 GbE NIC; exact model unspecified |
| Case | NZXT H710, black |
| CPU cooler | Deepcool GAMMAX GTE V2 |
| Additional fans | Two NZXT Aer F 120 fans |
| Power supply | be quiet! Pure Power 11 700W CM Gold |
| Accessory | NZXT USB Expansion |

</details>


For the conversion, I replaced the original Seagate Barracuda 2 TB HDD with the mirrored data drives, expanded the RAM from 16 to 32 GB, and added the network adapter. I removed the MSI GeForce RTX 2070 SUPER VENTUS OC, cleaned the system, and repositioned the drive tray for the new disks.

I manage the apps through TrueNAS **Install via YAML**, which loads the Compose files from this repository. That keeps the definitions in Git and app management in TrueNAS. The [operations notes](operations.md#deployment-workflow) show the include pattern and where the commands run.

## Storage layout

I keep the Compose files in `stacks`, app state and secrets in `appdata`, user files in `data`, and backup files in `backups`. They are all on the same `tank` pool. Runtime state, databases, secrets, and user data stay outside Git.

<details>
<summary>Dataset tree and exact paths</summary>

Two kinds of storage appear in the tree:

- **ZFS dataset:** a separate filesystem with its own properties, permissions, and snapshot policy.
- **Ordinary directory:** a directory inside a dataset, sharing that filesystem.

That boundary matters for snapshots and hardlinks. `<app>` represents each application's directory or dataset.

```text
tank/                         ZFS pool/root dataset
├── stacks/                   ZFS dataset; this Git repository
│   ├── <app>/                ordinary directory; Compose source
│   ├── docs/                 ordinary directory; documentation
│   └── scripts/              ordinary directory; maintenance script sources
├── appdata/                  ZFS dataset
│   └── <app>/                dataset or ordinary directory; runtime state and secrets
├── data/                     ZFS dataset
│   ├── files/                ZFS dataset; Nextcloud user files
│   ├── photos/               ZFS dataset; Immich photo/video data
│   ├── office/               ZFS dataset; synchronized Office files
│   ├── creative/             ZFS dataset; synchronized Creative files
│   ├── games/                ZFS dataset; shared filesystem for game saves
│   └── media/                ZFS dataset
│       ├── audiobooks/       ordinary directory
│       ├── music/            ordinary directory
│       ├── movies/           ordinary directory
│       ├── tv/               ordinary directory
│       └── torrents/         ordinary directory
└── backups/                  ZFS dataset
    ├── aegis/                ZFS dataset; encrypted Aegis backups
    ├── databases/            ZFS dataset; per-app backup directories within it
    └── bin/                  ordinary directory; protected operational scripts
```

### How the paths map

The pool is mounted beneath `/mnt/tank`. Dataset names, host paths, and container paths refer to different views of the storage:

| Storage | TrueNAS host path | Inside code-server |
| --- | --- | --- |
| Git repository, `tank/stacks` | `/mnt/tank/stacks` | `/workspace` |
| Persistent editor home | `/mnt/tank/appdata/code-server` | `/config` |

For example, `tank/appdata/nextcloud` is a dataset name, while `/mnt/tank/appdata/nextcloud` is its host path.

Runtime state, databases, secrets, and user data stay outside Git. Compose references to these paths document the deployment without including their contents.

### Application-specific paths

I keep Syncthing state at `/mnt/tank/appdata/syncthing`, mounted at `/var/syncthing`. Its synchronized datasets have separate mounts:

| Host path | Syncthing path | Purpose |
| --- | --- | --- |
| `/mnt/tank/backups/aegis` | `/sync/aegis` | Encrypted Aegis backups |
| `/mnt/tank/data/office` | `/sync/office` | Office files |
| `/mnt/tank/data/creative` | `/sync/creative` | Creative files |

The Cleanuparr setup uses a dedicated `tank/appdata/cleanuparr` dataset, mounted directly at `/config`. The previous ordinary directory was assigned the preservation path `/mnt/tank/appdata/cleanuparr-retired`; the [operations notes](operations.md#storage-and-deployment) record the reported setup and outstanding host checks. A path existing under appdata does not by itself establish a child dataset; ordinary directories do not appear as separate entries in TrueNAS Datasets. See [dataset troubleshooting](troubleshooting.md#dataset-creation-reports-an-existing-path).

I keep Crafty's server files in `appdata/crafty-4/servers`. The former `tank/Apps` layout is retired; see [migration history](migrations.md) for the cutover and [media storage](services.md#media-storage) for Audiobookshelf's preserved container path.

The media directories share one ZFS filesystem, so hardlinks can stay within that filesystem. qBittorrent currently mounts only `media/torrents` at `/data/torrents`. The [media storage notes](services.md#media-storage) list the actual mounts.

</details>

## Storage access and protection

Each application runs with a configured service identity and scoped storage access. Effective access depends on:

- File ownership and Unix permission bits (POSIX permissions).
- Supplementary groups.
- Dataset access control lists (ACLs).

Syncthing uses `apps:apps` (`568:568`). I scope its dataset permissions to its app state and the three synchronized locations, with directory traversal and read/write access for that identity. I check effective ACL access as well as ownership and keep the root-only PostgreSQL backup permissions separate. Nextcloud and cron have read-only mounts configured for Office and Creative. I keep the Aegis backup dataset isolated from both containers. Host permissions still need to allow Nextcloud’s identity to read and traverse Office and Creative; the mounts do not grant filesystem access by themselves.

The [permissions procedure](troubleshooting.md#storage-permissions) explains how to inspect effective access without recursively changing the storage tree.

My mirror protects me against a single data-drive failure. I describe local history, database exports, exclusions, and recovery limits in [backups and snapshots](backups.md).

## Prometheus

Prometheus is the PC I moved to the living room. I now use Apollo for remote gaming and Steam Big Picture to browse and launch games.

I was aiming for a 120 FPS stream to a 120 Hz display, but I haven't recorded measured performance yet. I still need to note the current OS version, streaming client, monitor resolution, and dock limits.

<details>
<summary>Prometheus hardware and storage</summary>

| Component | Configuration |
| --- | --- |
| Host / current role | `prometheus`, remote gaming with Apollo and Steam Big Picture; current OS version unrecorded |
| CPU | AMD Ryzen 7 7800X3D, 8 cores / 16 threads |
| Motherboard | Gigabyte B650I AORUS ULTRA |
| GPU | PowerColor Radeon RX 7800 XT, 16 GiB VRAM; AMD integrated graphics also present |
| RAM | 32 GB DDR5; earlier Ubuntu inventory reported about 29 GiB usable and 8 GiB swap |
| Storage | Approximately 2 TB NVMe (`SHPP41-2000GM`); current partition layout unrecorded |
| Ethernet | Intel I225-V; earlier Ubuntu inventory used `igc` / `enp13s0` and negotiated 2.5 Gb/s full duplex |

</details>


I haven't recorded what I kept or removed from the old AI setup; the [retirement notes](migrations.md#local-ai-retirement) track that cleanup. My [network notes](networking.md#network-layout) still include the earlier Ubuntu route metrics, which I haven't rechecked on the gaming setup.
