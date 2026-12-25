"""SoapySDR as the RTL-SDR's record uses it, over the simulator's air, for test/bridges.cjs.

It stands on the PYTHONPATH of one bridge. No RTL-SDR is here: it proves what the server asks for
and what the page offers, and nothing about the hardware.
"""

from sim import SimDevice

SOAPY_SDR_RX = 1
RANGE = range(0, 50)


class Device(SimDevice):
    def __init__(self, _args=""):
        super().__init__(paced=True)

    def setGainMode(self, _direction, _channel, automatic):
        assert automatic is False

    def setGain(self, _direction, _channel, name, value):
        assert name == "TUNER" and value in RANGE, (name, value)

    def writeSetting(self, key, value):
        assert key == "biastee" and value in ("true", "false"), (key, value)
