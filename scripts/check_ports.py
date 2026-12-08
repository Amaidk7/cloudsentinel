"""Tell you whether the ports CloudSentinel needs are free on this computer.

Run:  python scripts/check_ports.py
"""
import socket

PORTS = {
    3417: "CloudSentinel web (Next.js)",
    54173: "CloudSentinel PostgreSQL",
    63791: "CloudSentinel Redis",
}


def is_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def main() -> int:
    busy = 0
    for port, name in PORTS.items():
        if is_in_use(port):
            busy += 1
            print(f"[BUSY] {port:<6} {name}  -> something is already using it")
        else:
            print(f"[free] {port:<6} {name}")
    if busy:
        print("\nChange the busy port in docker-compose.yml, .env and package.json.")
    return 1 if busy else 0


if __name__ == "__main__":
    raise SystemExit(main())
