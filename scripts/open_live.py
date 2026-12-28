"""Open the sign-in link only after the local server is accepting requests."""

import time

from live import active, configure, launch

if __name__ == "__main__":
    configure()
    for _ in range(60):
        if active():
            launch()
            break
        time.sleep(0.25)
