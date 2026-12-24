# wheels/

The Docker build installs Nomad Navigator's Python packages from this folder, so building on nomad1 needs no download.

The `.whl` files are large, so they are **not kept in git**. They are inside each release zip:

1. Download **nomad-navigator-X.Y.Z.zip** from the repository's Releases page.
2. Unzip it and copy its `wheels/*.whl` files into this folder.

The exact versions are listed in `../requirements.txt`.
