# Publishing Kivviq so people can install it normally

After this, nobody needs GitHub to use Kivviq:

| Language    | People will run                                   | Where it lives   |
|-------------|---------------------------------------------------|------------------|
| Python      | `pip install kivviq`                              | PyPI             |
| TypeScript  | `npm install kivviq`                              | npm              |
| Go          | `go get github.com/DayveLite/Kivviq/sdk-go`       | Go (from GitHub) |
| C#          | `dotnet add package Kivviq`                       | NuGet            |
| Java        | `io.github.dayvelite:kivviq` in pom.xml           | Maven Central    |

You do this one language at a time. Do them in this order (easiest first).
Never paste a token or password into chat, code or a file. They only go in the GitHub "Secrets" box below.

## How every release works (the same trick each time)

1. You make a **secret** on GitHub (a password only the robot can read).
2. You push a **tag** (a label like `py-v0.3.0`).
3. The robot in the **Actions** tab builds the package and uploads it.

To add a secret: github.com/DayveLite/Kivviq -> **Settings** -> **Secrets and variables** -> **Actions** -> **New repository secret**.

To push a tag, in the terminal (inside your Kivviq folder):

    git checkout main
    git pull
    git tag THE-TAG-NAME
    git push origin THE-TAG-NAME

Then open the **Actions** tab and watch the "Release" run. Green tick = published.

## 1. Python (new version 0.3.0)

> **Stop. Do not push this tag yet.** Version 0.3.0 sends its events to a new address on the Kivviq backend (`/api/v1/telemetry/batch`). Until the backend has that address, every event from 0.3.0 would be refused. Release 0.3.0 only after the backend update is live and you have tested it. Do **not** release 0.2.0: it was never published, and its changes are inside 0.3.0.

You already have a PyPI account and published 0.1.0.

1. pypi.org -> Account settings -> **API tokens** -> **Add API token**. Scope: only the project `kivviq`. Copy it.
2. GitHub secret name: `PYPI_API_TOKEN`. Value: the token.
3. Tag: `py-v0.3.0`
4. Check it worked (in a new empty folder):

       python -m venv t && t\Scripts\activate
       pip install "kivviq[anthropic]"
       python -c "import kivviq; print(kivviq.__version__)"

   It must print `0.3.0`.

(Or, the way you did it before: `cd sdk`, `python -m build`, `twine upload dist/*`.)

## 2. Go

No account and no secret. The tag is the release.

1. Tag: `sdk-go/v0.1.0`
2. Check (in a new folder with a Go project): `go get github.com/DayveLite/Kivviq/sdk-go@v0.1.0`

## 3. TypeScript (npm)

1. Check the name is free: open npmjs.com/package/kivviq. If a page exists, the name is taken.
   Then change `"name"` in `sdk-typescript/package.json` to something free like `kivviq-sdk`, and tell me so I update the website.
2. Make an account at npmjs.com and turn on two-factor login.
3. Avatar -> **Access Tokens** -> **Generate New Token** -> a token that can publish. Copy it.
4. GitHub secret name: `NPM_TOKEN`.
5. Tag: `npm-v0.1.0`
6. Check: `npm install kivviq` in a new folder.

## 4. C# (NuGet)

1. Check the name: open nuget.org/packages/Kivviq. If it exists, the name is taken (tell me, I will rename it).
2. Make an account at nuget.org (sign in with Microsoft).
3. Username menu -> **API Keys** -> **Create**. Glob pattern: `Kivviq*`. Scope: Push. Copy it.
4. GitHub secret name: `NUGET_API_KEY`.
5. Tag: `nuget-v0.1.0`
6. NuGet takes about 10 minutes to show the package after upload.

## 5. Java (Maven Central) - the hardest, do it last

1. Make an account at central.sonatype.com.
2. **Namespaces** -> add `io.github.dayvelite`. It gives you a code. Make a public GitHub repository named exactly that code, then click Verify. Delete the repository afterwards.
3. Username menu -> **View Account** -> **Generate User Token**. Two values come out.
   GitHub secrets: `MAVEN_CENTRAL_USERNAME` and `MAVEN_CENTRAL_PASSWORD`.
4. Make a signing key (install "Gpg4win" on Windows first):

       gpg --full-generate-key
       gpg --list-secret-keys --keyid-format long
       gpg --keyserver keyserver.ubuntu.com --send-keys YOUR_KEY_ID
       gpg --armor --export-secret-keys YOUR_KEY_ID

   The last command prints a long block of text. Copy all of it, including the BEGIN and END lines.
   GitHub secret `GPG_PRIVATE_KEY`: that block.
   GitHub secret `GPG_PASSPHRASE`: the password you chose for the key.
5. Tag: `java-v0.1.0`
6. Maven Central can take from 15 minutes to a couple of hours to show it.

## After each one is live

Tell me which are live. I will change the website from "From GitHub" to "Available" and
swap the install instructions to the one-line commands.

## Releasing again later

Change the version number (Python: the `VERSION` file; npm: `package.json`; Java: `pom.xml`; C#: pass the tag),
merge it, then push a new tag with the new number. You can never upload the same version twice.
