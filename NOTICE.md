# NOTICE

This repository contains several categories of material with different provenance.

## Original local tooling (MIT)

The DSH plugin bundle (`yayi-dsh-bundle/` host/client/workbench code), local canvas
tooling (`skills/claude-design-yayi/scripts/artifact.mjs` and integration changes),
workspace configuration, Yayi Design specifications, and the example canvas projects
are original work contributed here and covered by the repository's MIT `LICENSE`.

## Canvas editor runtime (derived material)

The files under `yayi-dsh-bundle/editor/editor/` include a local build adapted from
the claude.ai Design (canvas) Artifact type and its bundled third-party libraries.
The original skill metadata describes this portion as derived from Anthropic's
claude.ai Artifact types and not MIT-licensed. The repository maintainer has
confirmed they hold the necessary authorization to publicly redistribute the
current editor and its derived resources as part of this distribution. No claim is
made that this derived portion is MIT-licensed.

## Third-party dependencies

The editor bundles third-party libraries (Babel, React, Base UI, Floating UI,
TanStack, and others). Their license texts and copyright notices are preserved in
`yayi-dsh-bundle/editor/THIRD-PARTY-LICENSES.txt` and the matching file under
`skills/claude-design-yayi/scripts/editor/`. Those notices govern the corresponding
third-party code and must be retained in any redistribution.

## Fonts and assets

Google Fonts notices used by the editor are preserved under
`yayi-dsh-bundle/editor/editor/artifact-type/reference/`. The Yayi icon and preview
artwork in the bundle are original artwork created for this plugin.

## Contact

Repository: https://github.com/erinwangstudio-art/yayidesign
