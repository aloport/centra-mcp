# The CIS in the panel

The respondents living in Andalusia (CCAA = 1) of the CIS's monthly barometers,
weighted with the CIS's regional weight (PESOCCAA), as a second source.

- `estudios.json`: the barometers used (written by `gen_specs.py`).
- `cache/`: the estimates of every indicator for each barometer. The build
  recomputes them where the CIS's microdata are on the computer and otherwise
  reads them from here, so the workflow on GitHub never needs the microdata.
  The repository holds estimates only.
- `export_labels.R` and `gen_specs.py`: add or refresh barometers. Export the
  answer labels, then generate the specs (codes are mapped by their labels,
  because the CIS renumbers some answers between studies):

```sh
CIS_MCP_DATA_DIR=~/mcp-servers/cis-data Rscript dashboard/cis/export_labels.R /tmp/labels.json
python3 dashboard/cis/gen_specs.py /tmp/labels.json
CIS_MCP_DATA_DIR=~/mcp-servers/cis-data Rscript dashboard/build.R
```
