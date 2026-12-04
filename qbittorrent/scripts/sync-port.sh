#!/bin/sh
# Repair missed Gluetun callbacks without credentials or access to Docker.
# Gluetun's firewall remains responsible for VPN isolation at all times.
set -u

port_file=${VPN_SYNC_PORT_FILE:-/run/port-forward/port}
qbit_url=${VPN_SYNC_QBIT_URL:-http://127.0.0.1:33080}
health_url=${VPN_SYNC_HEALTH_URL:-http://127.0.0.1:9999/}
interval=${VPN_SYNC_INTERVAL:-30}
last_status=

# Restrict even configurable endpoints to loopback; never send preferences to LAN.
printf '%s' "$qbit_url" | jq -Re 'test("^http://127[.]0[.]0[.]1:[0-9]{1,5}$")' >/dev/null 2>&1 || exit 1
printf '%s' "$health_url" | jq -Re 'test("^http://127[.]0[.]0[.]1:[0-9]{1,5}/?$")' >/dev/null 2>&1 || exit 1
case "$interval" in ''|0*|*[!0-9]*) exit 1 ;; esac

report() {
    if [ "$1" != "$last_status" ]; then
        printf '[vpn-port-sync] %s\n' "$1"
        last_status=$1
    fi
}

request() {
    # Do not print responses or curl diagnostics: preferences may contain secrets.
    curl --disable --noproxy '*' --silent --fail --connect-timeout 2 --max-time 5 "$@" 2>/dev/null
}

read_port() {
    # Reject empty writes, multiple ports, out-of-range numbers and nonnumeric input.
    jq -Rse 'select(test("^[1-9][0-9]{0,4}\\n?$")) | tonumber |
        select(. >= 1 and . <= 65535)' "$port_file" 2>/dev/null
}

matches() {
    jq -e --argjson port "$desired_port" --arg interface "$desired_interface" '
        .listen_port == $port and
        .current_network_interface == $interface and
        .current_interface_address == "" and
        .random_port == false and .upnp == false
    ' >/dev/null 2>&1
}

sync_once() {
    if ! request --output /dev/null "$health_url"; then
        report 'Waiting for a healthy VPN; no settings changed.'
        return 1
    fi
    desired_port=$(read_port) || {
        report 'Waiting for a valid forwarded port; no settings changed.'
        return 1
    }
    desired_interface=tun0

    preferences=$(request "$qbit_url/api/v2/app/preferences") || {
        report 'qBittorrent API unavailable; check readiness and localhost authentication bypass. Retrying.'
        return 1
    }
    if ! printf '%s' "$preferences" | jq -e 'type == "object" and has("listen_port")' >/dev/null 2>&1; then
        report 'Unexpected qBittorrent API response; no settings changed.'
        return 1
    fi
    if printf '%s' "$preferences" | matches; then
        report 'VPN interface and forwarded port are synchronized.'
        return 0
    fi

    # Recheck after the API read so a VPN teardown or port rotation cancels this repair.
    if ! request --output /dev/null "$health_url" ||
        [ "$(read_port)" != "$desired_port" ]; then
        report 'VPN or forwarded port changed during the check; retrying.'
        return 1
    fi
    payload=$(jq -nc --argjson port "$desired_port" '{
        listen_port: $port, current_network_interface: "tun0",
        current_interface_address: "", random_port: false, upnp: false
    }')
    if ! request --output /dev/null --data-urlencode "json=$payload" \
        "$qbit_url/api/v2/app/setPreferences"; then
        report 'Could not update qBittorrent; retrying.'
        return 1
    fi
    if request "$qbit_url/api/v2/app/preferences" | matches; then
        report 'Restored tun0 and the current forwarded port; verified through the API.'
        return 0
    fi
    report 'qBittorrent did not retain the expected settings; retrying.'
    return 1
}

case "${1:-}" in
    --once) sync_once; exit $? ;;
    '') ;;
    *) exit 1 ;;
esac

trap 'exit 0' TERM INT
while :; do
    sync_once || :
    sleep "$interval" &
    wait "$!" || :
done
