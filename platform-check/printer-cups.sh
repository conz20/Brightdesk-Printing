#!/usr/bin/env bash
# Adds a real queue to the print system of this Mac or Linux computer. Its printer is the IPP Everywhere test
# printer that comes with CUPS, which keeps the paper in a folder. For checking computers only, not for your own.
set -euo pipefail

name=${BRIGHTDESK_CHECK_PRINTER:-Brightdesk_Check}
paper=${BRIGHTDESK_CHECK_PAPER:?Set BRIGHTDESK_CHECK_PAPER to the folder for the paper.}
port=${BRIGHTDESK_CHECK_PORT:-8632}
as_admin() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo -n "$@"; fi; }

mkdir -p "$paper"
printer=$(command -v ippeveprinter || true)
[ -n "$printer" ] || { echo "ippeveprinter is not on this computer." >&2; exit 1; }
nohup "$printer" -k -d "$paper" -p "$port" -n localhost -r off -2 -s 20,20 -f application/pdf,image/pwg-raster,image/urf "$name" >"$paper.log" 2>&1 &

for _ in $(seq 1 40); do
  if as_admin lpadmin -p "$name" -E -v "ipp://localhost:$port/ipp/print" -m everywhere 2>"$paper.lpadmin.log"; then
    as_admin lpadmin -d "$name"
    lpstat -d -p -a
    exit 0
  fi
  sleep 1
done
cat "$paper.log" "$paper.lpadmin.log" >&2
exit 1
