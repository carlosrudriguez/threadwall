# Contributing

Bug reports, ideas and pull requests are welcome.

## Report a problem

Open an issue with your Threadwall version, your T3 Code version, your system, what you did and what happened. Remove private thread titles, paths and messages from screenshots and logs. Problems that remain after **View → Restore Bundled Frontend** belong to T3 Code itself, not here.

## Propose a change

1. For anything larger than a fix, open an issue first so we can agree on the approach.
2. Read [AGENTS.md](AGENTS.md). It explains the rules behind the board, for people as well as coding agents.
3. Keep the change small, and add a test that fails without it: `tests/model.test.mjs` for logic, `tests/themes.test.mjs` for the themes, the browser suites for anything on screen.
4. Run `npm test` with Node 24 or newer. For an integrated build, review the development requirements below.
5. Update the [guide](docs/guide.md) and the [feature list](docs/features.md) if people will notice the change.

Use synthetic data in tests and screenshots, and keep T3 Code’s logos out of the repository.

## Change a theme

Edit `themes/source/core.css`, which all three share, or one of the palettes beside it. Then run `npm run themes` and commit the finished files too. Never edit those by hand.

## Development builds

People installing Threadwall only need a [release ZIP](INSTALL.md). The following commands are for maintainers on macOS with Git, Node 24+, npm, Chrome, zip and unzip.

- `npm test` runs offline tests for the board, theme source and launchers.
- `npm run verify` downloads the pinned upstream checkout, build tools and packages into a disposable directory. Allow several GB of temporary space. It applies the overlay, builds the frontend, replaces the upstream product branding and checks the types, React Compiler and browser suites. The result is in `dist/`. Move an existing build first.
- `npm run build` skips the full checks. The packager rejects such a build.

## Publish a release

1. Update the version, links and compatibility information. In the [feature list](docs/features.md), give the entries this release includes its version, and correct the totals. Run `npm test` and `npm run verify` from the final source.
2. Review the branding and dependency notices. Use only synthetic data in screenshots. Never distribute an unmodified upstream build.
3. Run `npm run package` with a fresh `release/` folder. It verifies the build receipt, theme source and product identity.
4. Run `node tests/release.mjs` to extract the downloads, compare their payloads and exercise file copies in temporary homes. With Playwright available, add `--browser` to test the installed frontend and import the themes offline. The shell checks run on the current machine. Test each launcher on its target system when available and identify any remaining gaps.
5. Publish the three platform ZIPs from `release/` as GitHub release assets. Keep build outputs and local profiles out of Git.

## Support a new T3 Code release

1. Update `version` in `scripts/build.mjs` and `revision` in `scripts/verify.mjs` together.
2. Run `npm run verify`. `scripts/integrate.mjs` names every place in T3 Code that no longer matches.
3. Review T3 Code’s routing, Settings, sidebar and thread selectors for changes the script cannot see.
4. Raise the version in `package.json`, and the T3 Code version in the README, INSTALL.md and AGENTS.md.
5. Try the build with a real thread, and switch the board off and on.

By contributing you agree that your work is available under the [MIT License](LICENSE).
