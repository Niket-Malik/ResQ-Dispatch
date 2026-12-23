# Contributing

Clone the repository and follow [Installation](INSTALLATION.md). Use synthetic data. The backend suite creates a temporary SQLite database. Set RESQ_DATABASE_URL to a separate SQLite file before running browser tests or manual integration checks. Browser tests write records.

Before submitting changes, run the Windows or Ubuntu verification script and the production browser suite described in [Testing](TESTING.md). Include regression coverage for changed behavior. Keep the OS demonstrations compatible with the native Windows and POSIX paths.

Edit requirements.in for Python dependency changes and regenerate the hash-locked requirements.txt using its header command. Update the npm lockfile for frontend dependency changes. Keep generated artifacts and local settings out of Git. Preserve the bundled JSON library license when redistributing the source.
