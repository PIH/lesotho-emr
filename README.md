# PIH Lesotho EMR Distribution

This repository defines the OpenMRS distribution for PIH Lesotho. It packages together the [PIH EMR](https://github.com/PIH/pihemr) parent distribution,
Lesotho-specific content, and the PIH EMR frontend into a single deployable artifact.
For more background on OpenMRS distributions, see the [OpenMRS wiki](https://wiki.openmrs.org/display/docs/OpenMRS+Distributions).

## Repository Structure

| Directory | Description                                                                                |
|---|--------------------------------------------------------------------------------------------|
| [`content/`](content/README.md) | Lesotho-specific OpenMRS content package (Initializer and O3 configuration files)          |
| [`distro/`](distro/README.md) | Distribution definition — resolves all component versions into `openmrs-distro.properties` |

## Components

| Component | Artifact |
|---|---|
| PIH EMR parent distro | `org.openmrs.distro:pihemr` |
| PIH EMR shared content | `org.pih.openmrs:pihemr-content` |
| Lesotho content | `org.pih.openmrs:lesotho-content` |
| PIH EMR frontend | `org.pih.openmrs:openmrs-frontend-pihemr` |

Component versions are defined in `distro/pom.xml` and resolved into `distro/openmrs-distro.properties` at build time.

## Supported Configuration Profiles

| Site | PIH Config |
|---|---|
| `kol-ci` | `lesotho,lesotho-kol-ci` |

## Using the OpenMRS SDK

Developers can use the OpenMRS SDK to set up, update, and run local OpenMRS instances.
All normal [OpenMRS SDK](https://wiki.openmrs.org/display/docs/OpenMRS+SDK) commands are supported.

One can also use the `openmrs-sdk` command supplied by the [`openmrs-contrib-distro-tools`](https://github.com/PIH/openmrs-contrib-distro-tools) CLI if that is more convenient.
Follow the installation instructions in that repo first if you wish to use this command.
Consult the [`openmrs-contrib-distro-tools` README](https://github.com/PIH/openmrs-contrib-distro-tools/README.md)
for more information on each supported command and configuration option.

#### Setting up a new SDK server

Whenever one creates a new SDK server, there are several options one has to configure it.  One must specify the
distribution to install, the PIH Config to use, the Tomcat port, the Debug port, the Java version, and whether to
connect to an existing database or to create a new one, and whether to do so in the default SDK Docker container,
one's own Docker container, or in a native MySQL server.  The `openmrs-sdk` documentation provides a full list of
these options, which can be set via environment variables.

The least configuration required to get up and running is to specify the PIH Config only, which will use all
other defaults including the database, which will use the built-in SDK Docker container.:

```
PIH_CONFIG=lesotho,lesotho-kol-ci \
openmrs-sdk create <server-id>
```

Many developers maintain their own MySQL Docker container into which they maintain their various SDK servers.  For example,
one might have an existing MySQL Docker container named `mysq56` exposing port 3308, and with a root password of `password`.
To use this container instead, simply add the appropriate additional environment variables as documented in the README:

```
PIH_CONFIG=lesotho,lesotho-kol-ci \
DB_CONTAINER=mysql56 \
DB_PORT=3308 \
DB_PASSWORD=password \
openmrs-sdk create <server-id>
```

#### Running an SDK server

This is just a thin wrapper around the native OpenMRS SDK maven command:

```bash
openmrs-sdk run <server-id>
```

#### Updating a server with the latest distribution (war, modules, owas, config, frontend)

```bash
openmrs-sdk update <server-id>
```

#### Updating only the configuration of a server

Unlike a full update, this only updates the configuration files and is intended to be faster, suitable for
more rapid iteration of content changes for testing.

```bash
openmrs-sdk update-config <server-id>
```

### Using Docker

For each supported configuration profile, an example environment file is provided in the repo root to get started quickly.
Because this file is found in the distribution repository, it is assumed that this is checked out on your machine, and
that `openmrs-docker` commands are running from the root of the distribution repository — it sets `OPENMRS_DISTRO_DIR`
to this location. If you're using it as an example for running elsewhere, you may need to change or remove that.

To use the example environment file for `kol-ci` to get up and running with a new instance:

```bash
source kol-ci.env
openmrs-docker kol-ci create
# Optional, but speeds up initial startup
openmrs-docker kol-ci initialize --from-image partnersinhealth/lesotho-emr-seed-lesotho:latest
openmrs-docker kol-ci start
openmrs-docker kol-ci wait  # until every service is ready
```

New to these tools? [Getting to know the tools](https://github.com/PIH/openmrs-contrib-distro-tools/blob/main/docs/getting-to-know-the-tools.md) walks through what
`openmrs-docker` and `pihx` can do.

Once created, day-to-day commands only need the instance name:

```bash
openmrs-docker kol-ci stop
openmrs-docker kol-ci logs
openmrs-docker kol-ci destroy
```

## CI and Publishing

CI is handled by GitHub Actions. On every push to `main`, the [Build and deploy](.github/workflows/build-and-deploy-to-openmrs-jfrog.yml) workflow:

1. Builds and publishes the Maven artifact `org.pih.openmrs:lesotho-distro` to the OpenMRS JFrog: snapshots to [`modules-pih-snapshots`](https://openmrs.jfrog.io/artifactory/modules-pih-snapshots/org/pih/openmrs/lesotho-distro/), releases (from the [release workflow](.github/workflows/release-to-openmrs-jfrog.yml)) to [`modules-pih`](https://openmrs.jfrog.io/artifactory/modules-pih/org/pih/openmrs/).
2. Builds and pushes a multi-platform Docker image (amd64 + arm64) to Docker Hub at [`partnersinhealth/lesotho-emr`](https://hub.docker.com/r/partnersinhealth/lesotho-emr), tagged with both `latest` and the Maven project version.

A separate [Build seeded images](.github/workflows/build-seeded-images.yml) workflow runs nightly and publishes a pre-initialized seed image to Docker Hub as `partnersinhealth/lesotho-emr-seed-lesotho`.

A separate [Update Versions](.github/workflows/update-versions.yml) workflow runs hourly and automatically commits any available snapshot dependency updates to `main`.
