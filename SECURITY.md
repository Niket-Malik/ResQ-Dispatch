# Security

ResQ-Dispatch runs as a single-process, loopback-only educational demonstration using synthetic records. The bundled accounts use public demo credentials. Keep the supplied demo launcher and database local and use synthetic data only.

Report suspected security issues privately to the maintainer through GitHub private vulnerability reporting if available. Include the affected version, impact, and environment details. Please omit credentials, session cookies, and personal information.

The dependency lock retains ReportLab's Pillow dependency. The vendor identifies Pillow 13.1.0 as the fix for the ImageMath advisory. This version was unavailable from the public package index during verification. The report path generates text and does not process submitted images. Track the patched release and rerun dependency and report tests after updating the lock.
