# Publishing CodeUnit Redact on GitHub (browser only)

No command line is needed. GitHub's web pages may change slightly over time, so use these steps as a guide.

## 1. Check before you upload
- The licence is MIT. The third-party notices remain: compromise (MIT) and webextension-polyfill (MPL-2.0).
- Make sure no personal data, keys or private links are in the files. The test dataset is synthetic.
- Remove the Chrome and Firefox zip files from the upload. Attach them to a release instead (step 6).

## 2. Create the repository
1. Sign in at github.com and click the + at the top right, then New repository.
2. Name: codeunit-redact. Description: "Free browser extension that redacts personal data and secrets before you paste into AI chatbots. Runs locally."
3. Choose Public (only after the licence is confirmed) or Private while you prepare.
4. Tick "Add a README" only if you have not made one. Otherwise leave the boxes empty.
5. Click Create repository.

## 3. Upload the files
1. On the empty repository, click "uploading an existing file".
2. Drag in the contents of the CodeUnit-Redact-launch folder, not the folder itself.
3. Check the file list. You should see README.md, LICENSE, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, extension/, tests/, docs/ and .github/.
4. Type a commit message such as "Initial release 3.0.1" and click Commit changes.

Note: the browser upload may skip folders that start with a dot. If .github is missing, create it: click Add file > Create new file, then type .github/ISSUE_TEMPLATE/bug_report.md as the name and paste the content.

## 4. Settings to turn on
- Settings > Branches > Add ruleset for main: require a pull request before merging, require 1 approval, block force pushes.
- Settings > Code security: turn on Dependabot alerts, Dependabot security updates, secret scanning and push protection, and private vulnerability reporting.
- Settings > General > Features: keep Issues on. Turn Discussions on only if you will answer them.

## 5. Protect against accidents
- Add a branch protection rule so nobody pushes directly to main.
- Keep the two-factor sign-in on your GitHub account.

## 6. Make a release
1. Click Releases > Create a new release.
2. Tag: v3.0.1. Target: main.
3. Title: CodeUnit Redact 3.0.1. Describe the changes from docs/CHANGELOG.md.
4. Attach codeunit-redact-3.0.1-firefox.zip and codeunit-redact-3.0.1-chrome.zip from extension/.
5. Click Publish release.

## 7. Later updates
- Edit a file on the web: open it, click the pencil, change it, and commit.
- For bigger changes, create a branch, open a pull request, and merge it after review.

## Limits of browser-only work
- Large folders can be slow to upload, and very large files are refused.
- Some hidden files may be skipped. Check the file list after each upload.
- You cannot run the tests in the browser. Run them locally or ask a developer to check each release.
