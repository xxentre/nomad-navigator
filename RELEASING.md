# Making a release

Each new version arrives as **nomad-navigator-X.Y.Z.zip**. To publish it:

1. Copy the new files into your working copy (see *Every new version* in the GitHub setup guide).
2. `bash scripts/check-version.sh X.Y.Z` must say ✅.
3. Look over the changes: `git status`, then `git diff --stat`.
4. Commit: `git add -A` then `git commit -S -m "Nomad Navigator X.Y.Z"`.
5. Tag: `git tag -s vX.Y.Z -m "Nomad Navigator X.Y.Z"`.
6. Push both: `git push` then `git push origin vX.Y.Z`.
7. On GitHub: **Releases › Draft a new release**, choose tag `vX.Y.Z`, title `Nomad Navigator X.Y.Z`, paste that version's release description, attach **nomad-navigator-X.Y.Z.zip**, and press **Publish release**.
8. Publishing starts the **image** workflow (Actions tab). It takes the wheels from the zip, checks them against `wheels/SHA256SUMS`, builds and test-starts the image, and publishes `ghcr.io/xxentre/nomad-navigator:X.Y.Z` and `:latest`. Wait for its green ✓. If it fails, fix it and run it again with **Actions › image › Run workflow** and the version.

## Which number goes up (Semantic Versioning)

- **PATCH** (1.1.0 → 1.1.1): fixes only.
- **MINOR** (1.1.0 → 1.2.0): new features that keep working with existing installs and data.
- **MAJOR** (1.x → 2.0.0): a change that needs something more from people updating, beyond the usual steps (for example, data that must be converted or settings that no longer carry over).

A version number is never reused. If a release has a problem, fix it in the next PATCH version.
