# Releasing

Versions are SemVer `X.Y.Z`, starting at `0.0.1`. A release takes two workflows.

1. **Prepare Release**: in Actions, select Prepare Release, then Run workflow on `main`, choosing `patch`, `minor`
   or `major` (or an exact version). The workflow:
   - picks the version with [`scripts/release-version.mjs`](../scripts/release-version.mjs)
   - bumps `package.json` and `server.json` (the MCP Registry listing), then builds and tests
   - commits `release: vX` and pushes the commit together with the annotated tag `vX`. The push is atomic and
     never forced, so it fails if `main` moved during the run.
   - creates a draft GitHub release with generated notes
2. **Publish**: review the draft, add the upgrade notes from the Unreleased section of [`CHANGELOG.md`](../CHANGELOG.md)
   (then give that section the version's heading), and publish it. That runs [`publish.yml`](workflows/publish.yml), which builds and
   tests the tag once without credentials, and validates `server.json`. It then publishes that same tarball to npm
   (with provenance) and to GitHub Packages as `@arvindrk/us-gov-public-data`, and lists the
   version in the [MCP Registry](https://registry.modelcontextprotocol.io) as
   `io.github.arvindrk/us-gov-public-data`. The registry login uses GitHub OIDC, so it needs no secret.

To publish an existing release tag from CI on demand (for example after a failed run), open Actions, select
Publish, then Run workflow with the tag (e.g. `v0.0.2`).

## Version rules

- By default the patch number of the latest version on npm, in git tags, or in `package.json` goes up by one,
  for example `0.0.1` to `0.0.2`. Choose `minor` (`0.1.0`) or `major` (`1.0.0`) for bigger changes.
- An explicit version must be a plain `X.Y.Z` (no prerelease suffix) that is newer than every version on npm and
  every git tag.

## One-time setup (repository owner)

1. **npm credentials**, either or both:
   - `NPM_TOKEN` repository secret: an npm granular access token with read and write access to the package
     and 2FA bypass. npm can hold token publishes for approval under Staged Packages on npmjs.com, and plans to
     end direct publishing with 2FA-bypass tokens in January 2027.
   - **Trusted publisher** (preferred; no secret): on npmjs.com, open the package's Settings, then Trusted
     publishing, and add a GitHub Actions publisher: owner `arvindrk`, repository `us-gov-public-data`,
     workflow `publish.yml`, environment `npm`, with `npm publish` allowed. When it is set, npm uses it instead
     of the token.
2. Optional:
   - add required reviewers to the `npm` environment (Settings, then Environments)
   - enable immutable releases, so that published tags and assets can't change

The MCP Registry needs no setup: the first release that includes `server.json` creates the listing. Check it at
https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.arvindrk/us-gov-public-data.

## Troubleshooting

- **`E404 Not Found - PUT https://registry.npmjs.org/us-gov-public-data`**: npm rejected the credentials.
  The trusted publisher settings don't exactly match the repository, `publish.yml` or the environment, or
  `NPM_TOKEN` is missing or expired.
- **`EOTP`**: `NPM_TOKEN` does not bypass 2FA. Create a granular token with the bypass option.
- **Re-running a failed publish** uses the workflow file from the release tag's commit.
- **"Version … already exists"**: see [version rules](#version-rules).
- **MCP Registry "Package validation failed"**: the registry reads `mcpName` from the published npm package. It
  must equal the `name` in `server.json`; the publish job retries in case npm hasn't served the new version yet.
- **MCP Registry "invalid audience"**: `mcp-publisher` is too old for the registry. Update the version and
  checksum in [`scripts/install-mcp-publisher.sh`](../scripts/install-mcp-publisher.sh).
