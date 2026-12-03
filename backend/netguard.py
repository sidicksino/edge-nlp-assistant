"""Watch (and optionally block) every internet connection the backend tries to make.

Python reports each network operation to "audit hooks" (PEP 578). We listen to:
  socket.getaddrinfo  -> a name lookup (DNS), e.g. "huggingface.co"
  socket.connect      -> opening a connection to an address
Anything that is not this computer (127.0.0.1, ::1, localhost) is counted.
With block=True it is refused before a single byte leaves the computer.

The count is shown in Settings ("Data sent to the internet") and used by
scripts/test_offline.py. Model downloads from a web address are the only
expected internet use, and they count too.
"""

import ipaddress
import sys
import threading

LOCAL_NAMES = {"localhost", "localhost.localdomain", "", None}


def _is_local(host) -> bool:
    if isinstance(host, bytes):
        host = host.decode(errors="ignore")
    if host in LOCAL_NAMES:
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False  # a name like "example.com"


class NetGuard:
    def __init__(self, block: bool = False):
        self.block = block
        self.attempts: list[str] = []
        self._lock = threading.Lock()

    def install(self) -> "NetGuard":
        sys.addaudithook(self._hook)
        return self

    def _record(self, what: str) -> None:
        with self._lock:
            self.attempts.append(what)
        if self.block:
            raise PermissionError(f"Internet access is blocked (offline test): {what}")

    def _hook(self, event: str, args: tuple) -> None:
        if event == "socket.getaddrinfo":
            host = args[0]
            if not _is_local(host):
                self._record(f"name lookup {host}")
        elif event == "socket.connect":
            address = args[1]
            if isinstance(address, tuple) and not _is_local(address[0]):
                self._record(f"connect {address[0]}:{address[1]}")

    def summary(self) -> dict:
        with self._lock:
            return {"attempts": len(self.attempts), "last": self.attempts[-5:], "blocking": self.block}
