# TypeScript Workflow Management Platform

CSC461 Programming Languages — Fall 2026

Track 1 — Learn a New Programming Language

Primary language: TypeScript

This repository contains the Service Desk rebuild: a local IT service-request
management application built with Next.js, TypeScript, React, and PostgreSQL.
The application supports both PostgreSQL API mode and browser-only
`localStorage` mode.

## Application

See [`app/README.md`](./app/README.md) for prerequisites, setup, both storage
modes, migration and seed instructions, tests, architecture, and limitations.
The application code, SQL migrations, synthetic sample data, automated tests,
and package lockfile are in [`app/`](./app/).

## Repository contents

- `app/` — the Next.js application and its full-stack implementation.
- `Learning/` — TypeScript learning notes and exercises.

The rebuild is developed in its dedicated Git worktree. The original
application is kept separate and is not modified by the rebuild.
