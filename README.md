
# StateSync Continuum

### Your Work, Uninterrupted.

An offline-capable, intelligent, cross-device workspace that reconstructs unfinished working states instead of simply restoring saved data.

## Live Demo

https://statesync-continuum.onrender.com

## Hackathon Details

- Hackathon: SNH'26
- Track: Web Development
- Challenge: SNH-WD-01 — StateSync Web: Websites That Resume Themselves
- Project: StateSync Continuum
- Participant: Keerthana B
- Participation: Individual

## Problem Statement

Modern web applications often lose working context when users switch devices, experience network interruptions, close their browsers, or return to unfinished tasks.

Traditional applications restore saved data but frequently fail to reconstruct the user's editing position, workflow progress, temporary calculations, selected tasks, and unfinished actions.

This leads to repeated work, reduced productivity, and an interrupted user experience.

## Proposed Solution

StateSync Continuum provides a resilient workspace that captures, preserves, synchronizes, and reconstructs a user's working state across devices.

It combines persistent local storage, secure cloud synchronization, version-controlled updates, intelligent conflict resolution, and workflow recovery to help users continue their work with minimal interruption.

## Key Features

### 1. Intelligent State Reconstruction

- Restores unfinished drafts and project details.
- Preserves selected tasks and workflow stages.
- Captures navigation state and editing context.
- Restores supported cursor positions and text selections.
- Preserves temporary budget calculations.
- Provides a Smart Resume Assistant.

### 2. Cross-Device Synchronization

- Transfers workspace state between desktop and mobile devices.
- Synchronizes changes through a cloud database.
- Supports secure workspace restoration.
- Automatically saves linked workspace changes when connected.
- Uses version-controlled cloud updates.

### 3. Offline-First Experience

- Supports continued editing during network interruptions.
- Uses IndexedDB for persistent local backups.
- Uses a service worker for offline application availability.
- Protects unsynchronized local changes.
- Synchronizes pending changes after connectivity returns.

### 4. Intelligent Conflict Resolution

- Uses three-way comparison of base, local, and cloud states.
- Automatically merges compatible changes.
- Detects conflicting changes to the same field.
- Allows users to select local or cloud values.
- Prevents silent overwriting of conflicting work.

### 5. State History and Recovery

- Maintains local and cloud checkpoints.
- Supports manual checkpoint creation.
- Preserves previous cloud versions.
- Allows historical snapshots to be restored as new versions.
- Provides recovery options for accidental changes.

### 6. Secure Workspace Permissions

Supports three access roles:

| Role | Read | Write | Manage Access |
| --- | --- | --- | --- |
| Owner | Yes | Yes | Yes |
| Editor | Yes | Yes | No |
| Viewer | Yes | No | No |

- Private workspace access keys.
- Dedicated guest credentials.
- Server-side permission validation.
- Guest credential revocation.
- Read-only Viewer mode.
- Hashed credentials stored on the server.

### 7. Unfinished Workflow Recovery

Preserves multi-step workflow progress:

1. Define requirements
2. Prepare design
3. Review prototype
4. Finalize delivery

Completed steps, active steps, and workflow notes are preserved locally and synchronized with the cloud.

The Smart Continue feature helps users resume unfinished workflows without repeating completed steps.

## System Architecture
![StateSync Continuum System Architecture](docs/system-architecture.png)

```mermaid
flowchart TD
    A[Desktop Browser] --> C[React Workspace]
    B[Mobile Browser] --> D[React Workspace]

    C <--> E[LocalStorage and IndexedDB]
    D <--> F[LocalStorage and IndexedDB]

    C <--> G[Express REST API]
    D <--> G

    G --> H[Authentication and Permissions]
    H --> I[Version-Controlled State Updates]
    I <--> J[(MongoDB Atlas)]

    C --> K[Service Worker]
    D --> L[Service Worker]

    C --> M[Conflict Resolution]
    D --> N[Conflict Resolution]
```

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React.js |
| Build Tool | Vite |
| Programming Language | JavaScript |
| Styling | CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas |
| Database ODM | Mongoose |
| Local Persistence | LocalStorage, IndexedDB |
| Offline Support | Service Worker, PWA |
| Icons | Lucide React |
| Security | Helmet, Express Rate Limit, Node.js Crypto |
| Deployment | Render |
| Version Control | Git and GitHub |

## How It Works

1. The user opens or creates a workspace.
2. Working state is automatically captured locally.
3. IndexedDB maintains a persistent backup.
4. Authorized changes are synchronized with MongoDB.
5. Another device restores the workspace using an authorized access key.
6. Offline changes remain protected on the originating device.
7. When connectivity returns, pending changes are synchronized.
8. Compatible changes are merged automatically.
9. Conflicting changes require explicit user resolution.
10. The user resumes the recovered workspace.

## Project Structure

```text
StateSync_Continuum/
├── public/
│   ├── sw.js
│   └── manifest.webmanifest
├── server/
│   └── index.js
├── src/
│   ├── App.jsx
│   ├── App.css
│   ├── main.jsx
│   └── offlineStore.js
├── .gitignore
├── package.json
├── vite.config.js
└── README.md
```

## Installation and Setup

### Prerequisites

- Node.js
- npm
- MongoDB Atlas database
- Git

### Clone the Repository

```bash
git clone https://github.com/keerthanab9605/StateSync-Continuum.git
cd StateSync-Continuum
```

Repository access is required if the repository is private.

### Install Dependencies

```bash
npm install
```

### Configure Environment Variables

Create a `.env` file in the project root:

```env
MONGODB_URI=your_mongodb_connection_string
```

Never commit real database credentials or private workspace access keys.

### Start the Backend

```bash
npm start
```

### Start the Frontend

Open another terminal:

```bash
npm run dev
```

Development application:

http://localhost:5173

### Production Build

```bash
npm run build
```

```bash
NODE_ENV=production npm start
```

## Testing and Validation

The application was tested using desktop and mobile browsers, including a Mac and an iPhone, with both local and live deployment scenarios.

| Test Scenario | Result |
| --- | --- |
| Local state restoration | Passed |
| Cross-device workspace recovery | Passed |
| Offline editing | Passed |
| IndexedDB backup recovery | Passed |
| Reconnection synchronization | Passed |
| Automatic compatible-change merging | Passed |
| Same-field conflict detection | Passed |
| Manual conflict resolution | Passed |
| Cloud checkpoint recovery | Passed |
| Unfinished workflow recovery | Passed |
| Owner permissions | Passed |
| Editor permissions | Passed |
| Viewer read-only restrictions | Passed |
| Revoked credential read protection | Passed |
| Revoked credential write protection | Passed |
| Server-side Viewer write rejection | Passed |
| Production deployment | Passed |

### Live Conflict Resolution Evidence

During production testing:

- Both devices started at cloud version 110.
- The Mac synchronized a modified draft at version 113.
- The offline iPhone modified the same draft.
- Reconnecting the iPhone triggered conflict detection.
- The selected iPhone draft was saved at version 114.
- The Mac successfully restored the resolved workspace.

### Server-Side Permission Evidence

A direct unauthorized POST request using a Viewer credential returned:

```text
HTTP 403 Forbidden
success: false
message: Access denied or legacy workspace
```

This confirms that the tested write restriction is enforced by the backend, not only by the user interface.

These results represent functional testing of the implemented scenarios, not a comprehensive security or performance audit.

## Security Implementation

- HTTPS-enabled production deployment.
- Hashed workspace credentials.
- Server-side role-based authorization.
- Revocable guest access.
- Version-controlled database updates.
- API rate limiting.
- HTTP security headers.
- Environment-based database configuration.
- API response cache-control protection.

## Innovation

StateSync Continuum focuses on reconstructing working context rather than merely saving application data.

Its key innovation is the combination of:

- Context-aware state restoration.
- Offline-first persistence.
- Intelligent three-way conflict merging.
- Recoverable workflow progress.
- Secure cross-device continuity.

Together, these capabilities demonstrate how web applications can become more resilient to interruptions.

## Target Users

- Students working on academic projects.
- Developers managing unfinished tasks.
- Designers switching between devices.
- Remote professionals.
- Users with unstable internet connectivity.
- Individuals managing multi-step workflows.

## Potential Impact

StateSync Continuum aims to:

- Reduce repeated work.
- Minimize loss of editing context.
- Improve productivity.
- Support uninterrupted offline workflows.
- Improve continuity across devices.
- Provide greater control over shared workspace access.

## Current Limitations

- Offline changes cannot reach other devices until the originating device reconnects.
- Recovery depends on the most recently persisted state.
- Exact visual positioning may vary across screen sizes.
- Browser restrictions may affect focus and cursor restoration.
- Revocation prevents future cloud access but cannot erase previously downloaded local data.
- Render free-tier cold starts may temporarily delay initial loading.
- Large-scale performance and comprehensive security testing remain future work.

## Future Enhancements

- Real-time synchronization using WebSockets.
- Improved multi-user collaboration.
- User account-based authentication.
- Enhanced credential management.
- Workspace activity analytics.
- Automated testing and monitoring.
- Advanced state reconstruction for additional application types.


## Screenshots and Demonstration

### 1. Workspace Dashboard and Smart Resume Assistant

Captures the user's editing context and provides intelligent workspace resumption.

![Workspace Dashboard](docs/screenshots/dashboard.png)

### 2. Secure Cloud Workspace

Provides secure workspace access and cloud synchronization controls.

![Secure Cloud Workspace](docs/screenshots/secure-workspace.png)

### 3. Unfinished Workflow Recovery

Supports multi-step workflow tracking and continuation of unfinished tasks.

![Workflow Recovery](docs/screenshots/workflow-recovery.png)

### 4. Project Editor and State Management

Preserves unfinished drafts, workflow stages, selected components, and temporary budget calculations.

![Project Editor](docs/screenshots/project-editor.png)

### 5. Project Demonstration Video

The demonstration showcases the working functionality of
StateSync Continuum across Mac and iPhone devices.

- Intelligent state reconstruction
- Smart Resume Assistant
- Cross-device synchronization
- Offline editing and recovery
- Automatic and manual conflict resolution
- Cloud checkpoints and state history
- Secure role-based workspace permissions
- Unfinished workflow recovery

[▶ Watch the Project Demonstration Video](https://drive.google.com/drive/folders/1Fgm08y5jfY7TfycgJngXyi0mf3kEEFHJ?usp=share_link)
## Development Timeline

## Development Timeline

Initial prototyping and development were performed during the official SNH'26 hackathon period (1–6 December 2026). The project was subsequently enhanced through meaningful implementation improvements, production deployment, and functional validation.

## Author

Keerthana B

Computer Science and Engineering

Developed for the SNH'26 Web Development Hackathon.

---

**StateSync Continuum — Your Work, Uninterrupted.**
