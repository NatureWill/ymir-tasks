# Tracked local mesh assets

This directory holds `.glb` files of original models that have no external host. No object needs one at present, so
`manifest.json` lists no files.

To add one, place the file here and add its `file`, `sha256`, and `license` to `manifest.json`.
`scripts/prepare_objects.py` checks each listed file and seeds it into `ymir/artifacts/object-cache/` before compiling
the `ymir-tasks` object library.
