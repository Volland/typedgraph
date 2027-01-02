# Design

## Decisions

**1. The default is `.*`, for files as well as folders.** Top-level dot files were left out before, and `lat check` skips both at any depth.
- Rejected: only folders. A top-level `.eslintrc.js` would newly be scanned.

**2. Walks that do not follow the config stay as they are.** Listings such as the OKF export are not about annotations.
