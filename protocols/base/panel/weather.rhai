// The panel of a weather station without one of its own. A device keeps the parts it has the fields for.
[
  gauge("temperature"), gauge("humidity"), gauge("moisture"),
  compass("wind_from"), gauge("wind"), value("gust"), value("rain"),
  trend("temperature"), lamp("battery_ok"),
]
