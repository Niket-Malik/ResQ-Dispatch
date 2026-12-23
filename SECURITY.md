# Security

ResQ-Dispatch runs as a single-process, loopback-only educational demonstration using synthetic records. The bundled accounts use public demo credentials. Keep the supplied demo launcher and database local and use synthetic data only.

Report suspected security issues privately to the maintainer through GitHub private vulnerability reporting if available. Include the affected version, impact, and environment details. Please omit credentials, session cookies, and personal information.

CVE-2026-137940 was tracked when the PDF export used ReportLab. The current text-only export uses pypdf, so the locked environment no longer installs ReportLab or Pillow. Run dependency audits against a freshly installed locked environment. Older environments may still have packages left over from previous builds.

The project configures monthly Dependabot checks for Python, npm, and GitHub Actions.
