# Security policy

CloudSentinel is a **portfolio and learning project**. It runs locally against **simulated** AWS data and is
not intended to protect real production accounts.

## Scope

- No real AWS credentials are used or stored. The simulator forces dummy credentials.
- The seed script creates users with a **public, fake password**. Never run it against a public database.
- Do not deploy this project publicly without reading [docs/hosting.md](docs/hosting.md).

## Reporting a problem

Open a GitHub issue. If it is sensitive (for example a way to read another tenant's data), use GitHub's
"Report a vulnerability" feature on the repository instead of a public issue.

## Known limitations

See the *Limitations* section of the README and [docs/threat-model/threat-model.md](docs/threat-model/threat-model.md).
