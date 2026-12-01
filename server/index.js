import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(scrypt);

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

const production = process.env.NODE_ENV === "production";
const dist = fileURLToPath(new URL("../dist/", import.meta.url));

app.disable("x-powered-by");

if (production) app.set("trust proxy", 1);

app.use(helmet({
  strictTransportSecurity: production ? undefined : false,
  contentSecurityPolicy: {
    directives: {
      "upgrade-insecure-requests": production ? [] : null,
      "style-src": ["'self'", "'unsafe-inline'"]
    }
  }
}));

app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.use("/api/workspace", rateLimit({
  windowMs: 60000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Try again in a minute."
  }
}));

if (!production) app.use(cors({
  origin: [
    "http://localhost:5173",
    "http://172.20.10.2:5173"
  ]
}));

app.use(express.json({ limit: "100kb" }));

// Secure access key hashing
async function hashKey(
  key,
  salt = randomBytes(16).toString("hex")
) {
  const hash = await deriveKey(key, salt, 64);
  return `${salt}:${hash.toString("hex")}`;
}

// Verify workspace access key
async function verifyKey(key, stored) {
  if (!stored) return false;

  const [salt, hash] = stored.split(":");

  const actual = await deriveKey(key, salt, 64);
  const expected = Buffer.from(hash, "hex");

  return (
    actual.length === expected.length &&
    timingSafeEqual(actual, expected)
  );
}

// Remove sensitive information from responses
function publicWorkspace(workspace) {
  const result = workspace.toObject();

  delete result.accessKeyHash;
  delete result.checkpoints;
  delete result.guests;

  return result;
}

// Validate workspace access
function validAccess(req, res, next) {
  const key = req.get("X-Workspace-Key");

  if (
    !/^[a-zA-Z0-9_-]{1,80}$/.test(
      req.params.workspaceId
    )
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid workspace ID"
    });
  }

  if (!key || key.length < 24 || key.length > 128) {
    return res.status(401).json({
      success: false,
      message:
        "A workspace access key of 24–128 characters is required"
    });
  }

  req.workspaceKey = key;
  next();
}

// Workspace database schema
const workspaceSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: String,
      required: true,
      unique: true
    },

    accessKeyHash: {
      type: String,
      select: false
    },

    projectName: String,
    draft: String,
    budget: Number,
    spent: Number,
    stage: String,
    selectedTask: String,
    context: mongoose.Schema.Types.Mixed,
    workflow: mongoose.Schema.Types.Mixed,

    guests: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
      select: false
    },

    checkpoints: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
      select: false
    },

    version: {
      type: Number,
      default: 0
    }
  },
  { timestamps: true }
);

const Workspace = mongoose.model(
  "Workspace",
  workspaceSchema
);

// ========================================
// PHASE 5: DEVICE ACCESS AND PERMISSIONS
// ========================================

// Guest credentials are independent,
// revocable bearer tokens.
const digest = key =>
  createHash("sha256")
    .update(key)
    .digest("hex");

// Verify Owner, Editor and Viewer permissions
async function authorize(req, w, write = false) {
  if (!w) return false;

  if (await verifyKey(req.workspaceKey, w.accessKeyHash)) {
    req.role = "owner";
    return true;
  }

  const guest = (w.guests || []).find(
    g =>
      g.hash === digest(req.workspaceKey) &&
      !g.revoked
  );

  if (!guest || (write && guest.role !== "editor")) {
    return false;
  }

  req.role = guest.role;
  req.guest = guest;

  return true;
}

// Protect database updates against revoked credentials
function guestFilter(req) {
  return req.guest
    ? {
        guests: {
          $elemMatch: {
            id: req.guest.id,
            hash: req.guest.hash,
            role: "editor",
            revoked: false
          }
        }
      }
    : {};
}

// Prevent caching of private workspace responses
app.use("/api/workspace", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// Retrieve device access list
app.get(
  "/api/workspace/:workspaceId/devices",
  validAccess,
  async (req, res) => {
    try {
      const w = await Workspace.findOne({
        workspaceId: req.params.workspaceId
      }).select("+accessKeyHash +guests");

      if (!(await authorize(req, w))) {
        return res.status(403).json({
          success: false,
          message: "Access denied"
        });
      }

      const devices = (w.guests || [])
        .filter(
          g =>
            req.role === "owner" ||
            g.id === req.guest?.id
        )
        .map(
          ({
            id,
            label,
            role,
            revoked,
            createdAt
          }) => ({
            id,
            label,
            role,
            revoked,
            createdAt
          })
        );

      res.json({
        success: true,
        role: req.role,
        devices
      });

    } catch {
      res.status(500).json({
        success: false,
        message: "Device list unavailable"
      });
    }
  }
);

// Create Editor or Viewer access credentials
app.post(
  "/api/workspace/:workspaceId/devices",
  validAccess,
  async (req, res) => {
    try {
      const w = await Workspace.findOne({
        workspaceId: req.params.workspaceId
      }).select("+accessKeyHash +guests");

      if (
        !(await authorize(req, w)) ||
        req.role !== "owner"
      ) {
        return res.status(403).json({
          success: false,
          message: "Owner required"
        });
      }

      const { role, label } = req.body;

      if (
        !["editor", "viewer"].includes(role) ||
        typeof label !== "string" ||
        !label.trim() ||
        label.length > 80
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid role or label"
        });
      }

      const key = randomBytes(32).toString("hex");

      const guest = {
        id: randomBytes(16).toString("hex"),
        label: label.trim(),
        role,
        hash: digest(key),
        revoked: false,
        createdAt: new Date().toISOString()
      };

      const r = await Workspace.updateOne(
        {
          _id: w._id,
          accessKeyHash: w.accessKeyHash,
          "guests.99": { $exists: false }
        },
        {
          $push: {
            guests: guest
          }
        }
      );

      if (!r.matchedCount) {
        return res.status(409).json({
          success: false,
          message:
            "Credential limit reached or owner changed"
        });
      }

      res.json({
        success: true,
        key
      });

    } catch {
      res.status(500).json({
        success: false,
        message: "Credential creation failed"
      });
    }
  }
);

// Revoke guest access
app.delete(
  "/api/workspace/:workspaceId/devices/:id",
  validAccess,
  async (req, res) => {
    try {
      const w = await Workspace.findOne({
        workspaceId: req.params.workspaceId
      }).select("+accessKeyHash +guests");

      if (
        !(await authorize(req, w)) ||
        req.role !== "owner"
      ) {
        return res.status(403).json({
          success: false,
          message: "Owner required"
        });
      }

      const r = await Workspace.updateOne(
        {
          _id: w._id,
          accessKeyHash: w.accessKeyHash,
          "guests.id": req.params.id
        },
        {
          $set: {
            "guests.$.revoked": true
          }
        }
      );

      res.status(r.matchedCount ? 200 : 404).json({
        success: !!r.matchedCount
      });

    } catch {
      res.status(500).json({
        success: false,
        message: "Revocation failed"
      });
    }
  }
);

// ========================================
// HEALTH CHECK
// ========================================

app.get("/api/health", (req, res) => {
  res.json({
    application: "StateSync Continuum",
    status: "running",

    database:
      mongoose.connection.readyState === 1
        ? "connected"
        : "disconnected"
  });
});

// ========================================
// SECURE CLOUD SAVING
// ========================================

app.post(
  "/api/workspace/:workspaceId",
  validAccess,
  async (req, res) => {
    try {
      const {
        projectName,
        draft,
        budget,
        spent,
        stage,
        selectedTask,
        context,
        workflow,
        version
      } = req.body;

      const workspaceId = req.params.workspaceId;

      // Validate workspace data
      if (
        typeof projectName !== "string" ||
        typeof draft !== "string" ||
        !Number.isFinite(budget) ||
        !Number.isFinite(spent) ||
        ![
          "Planning",
          "Design",
          "Review",
          "Delivery"
        ].includes(stage) ||
        ![
          "Research",
          "Wireframes",
          "Prototype",
          "Testing"
        ].includes(selectedTask)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid workspace data"
        });
      }

      // Validate version
      if (!Number.isInteger(version) || version < 0) {
        return res.status(400).json({
          success: false,
          message: "Workspace version required"
        });
      }

      // Validate operational context
      if (
        context !== undefined &&
        (
          !context ||
          ![
            "Workspace",
            "State history",
            "Devices"
          ].includes(context.page) ||
          ![
            "",
            "title",
            "draft",
            "budget",
            "spent"
          ].includes(context.field) ||
          ![
            "top",
            "editor",
            "workflow",
            "components",
            "history",
            "devices"
          ].includes(context.section) ||
          !Number.isInteger(context.start) ||
          context.start < 0 ||
          context.start > 100000 ||
          !Number.isInteger(context.end) ||
          context.end < context.start ||
          context.end > 100000 ||
          typeof context.device !== "string" ||
          context.device.length > 80 ||
          typeof context.activity !== "string" ||
          context.activity.length > 80 ||
          typeof context.at !== "string" ||
          context.at.length > 40 ||
          !Number.isFinite(Date.parse(context.at))
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid operational context"
        });
      }

      // ========================================
      // PHASE 6: UNFINISHED WORKFLOW RECOVERY
      // ========================================

      const steps = [
        "Define requirements",
        "Prepare design",
        "Review prototype",
        "Finalize delivery"
      ];

      // Validate workflow progress and prevent
      // duplicate completed step records
      if (
        workflow !== undefined &&
        (
          !workflow ||
          !Array.isArray(workflow.completed) ||
          workflow.completed.length > steps.length ||
          new Set(workflow.completed).size !==
            workflow.completed.length ||
          !workflow.completed.every(
            s => steps.includes(s)
          ) ||
          !(
            workflow.active === null ||
            (
              steps.includes(workflow.active) &&
              !workflow.completed.includes(workflow.active)
            )
          ) ||
          typeof workflow.notes !== "string" ||
          workflow.notes.length > 4000
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid workflow progress"
        });
      }

      const values = {
        ...(workflow === undefined
          ? {}
          : {
              workflow: {
                completed: steps.filter(
                  s => workflow.completed.includes(s)
                ),
                active: workflow.active,
                notes: workflow.notes
              }
            }),

        projectName,
        draft,
        budget,
        spent,
        stage,
        selectedTask,

        ...(context === undefined
          ? {}
          : {
              context: {
                page: context.page,
                field: context.field,
                section: context.section,
                start: context.start,
                end: context.end,
                device: context.device,
                activity: context.activity,
                at: context.at
              }
            })
      };

      const existing = await Workspace.findOne({
        workspaceId
      }).select("+guests +accessKeyHash");

      // Reject unauthorized access
      if (
        existing &&
        !(await authorize(req, existing, true))
      ) {
        return res.status(403).json({
          success: false,
          message: "Access denied or legacy workspace"
        });
      }

      // Create a new secure workspace
      if (!existing) {
        if (version !== 0) {
          return res.status(409).json({
            success: false,
            message: "Workspace version conflict"
          });
        }

        const workspace = await Workspace.create({
          workspaceId,
          ...values,

          accessKeyHash: await hashKey(
            req.workspaceKey
          ),

          version: 1
        });

        return res.json({
          success: true,
          message: "Workspace saved to cloud",
          role: req.role || "owner",
          workspace: publicWorkspace(workspace)
        });
      }

      // Update only if the version matches
      // Preserve previous cloud state as a checkpoint
      const workspace =
        await Workspace.findOneAndUpdate(
          {
            workspaceId,
            accessKeyHash: existing.accessKeyHash,
            ...guestFilter(req),
            version
          },
          {
            $set: values,

            $inc: {
              version: 1
            },

            $push: {
              checkpoints: {
                $each: [
                  snapshot(
                    existing,
                    req.body.historyReason === "merge"
                      ? "Before conflict resolution"
                      : req.body.historyReason === "restore"
                        ? "Before checkpoint recovery"
                        : "Previous cloud version"
                  )
                ],

                $position: 0,
                $slice: 30
              }
            }
          },
          {
            new: true,
            runValidators: true
          }
        );

      // Conflict protection
      if (!workspace) {
        const latest = await Workspace.findOne({
          workspaceId
        }).select("+accessKeyHash +guests");

        if (!(await authorize(req, latest, true))) {
          return res.status(403).json({
            success: false,
            message: "Access revoked"
          });
        }

        return res.status(409).json({
          success: false,
          conflict: true,
          message: "A newer cloud workspace exists",

          workspace: latest
            ? publicWorkspace(latest)
            : null
        });
      }

      res.json({
        success: true,
        message: "Workspace saved to cloud",
        role: req.role || "owner",
        workspace: publicWorkspace(workspace)
      });

    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({
          success: false,
          conflict: true,

          message:
            "Workspace ID already exists. Restore using its access key or choose a new ID"
        });
      }

      console.error(
        "Cloud save error:",
        error.message
      );

      res.status(500).json({
        success: false,
        message: "Cloud save failed"
      });
    }
  }
);

// ========================================
// SECURE CLOUD RESTORATION
// ========================================

app.get(
  "/api/workspace/:workspaceId",
  validAccess,
  async (req, res) => {
    try {
      const workspace = await Workspace.findOne({
        workspaceId: req.params.workspaceId
      }).select("+guests +accessKeyHash");

      if (!workspace) {
        return res.status(404).json({
          success: false,
          message: "Workspace not found"
        });
      }

      // Verify access key and role
      if (
        !(await authorize(req, workspace, false))
      ) {
        return res.status(403).json({
          success: false,
          message: "Access denied or legacy workspace"
        });
      }

      res.json({
        success: true,
        message: "Workspace restored from cloud",
        role: req.role || "owner",
        workspace: publicWorkspace(workspace)
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        message: "Cloud recovery failed"
      });
    }
  }
);

// ========================================
// PHASE 4: CLOUD CHECKPOINTS AND HISTORY
// ========================================

// Create historical workspace snapshot
// Access keys are never included in snapshots
function snapshot(w, reason) {
  return {
    id: randomBytes(16).toString("hex"),

    reason,

    version: w.version,

    savedAt: new Date().toISOString(),

    device:
      w.context?.device || "Unknown device",

    payload: {
      projectName: w.projectName,
      draft: w.draft,
      budget: w.budget,
      spent: w.spent,
      stage: w.stage,
      selectedTask: w.selectedTask,
      workflow: w.workflow,
      context: w.context
    }
  };
}

// Retrieve cloud checkpoints
app.get(
  "/api/workspace/:workspaceId/checkpoints",
  validAccess,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const w = await Workspace.findOne({
        workspaceId: req.params.workspaceId
      }).select("+guests +accessKeyHash +checkpoints");

      if (
        !w ||
        !(await authorize(req, w, false))
      ) {
        return res.status(403).json({
          success: false,
          message: "Access denied"
        });
      }

      res.json({
        success: true,
        checkpoints: w.checkpoints || []
      });

    } catch {
      res.status(500).json({
        success: false,
        message: "History unavailable"
      });
    }
  }
);

// Save a named cloud checkpoint
app.post(
  "/api/workspace/:workspaceId/checkpoints",
  validAccess,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const w = await Workspace.findOne({
        workspaceId: req.params.workspaceId
      }).select("+guests +accessKeyHash");

      // Verify workspace access
      if (
        !w ||
        !(await authorize(req, w, true))
      ) {
        return res.status(403).json({
          success: false,
          message: "Access denied"
        });
      }

      // Prevent saving outdated checkpoints
      if (req.body.version !== w.version) {
        return res.status(409).json({
          success: false,
          message:
            "Cloud version changed. Synchronize first."
        });
      }

      const entry = snapshot(
        w,
        "Manual checkpoint"
      );

      entry.description =
        typeof req.body.description === "string"
          ? req.body.description.trim().slice(0, 120)
          : "";

      const result = await Workspace.updateOne(
        {
          _id: w._id,
          version: w.version,
          accessKeyHash: w.accessKeyHash,
          ...guestFilter(req)
        },
        {
          $push: {
            checkpoints: {
              $each: [entry],
              $position: 0,
              $slice: 30
            }
          }
        }
      );

      if (!result.matchedCount) {
        return res.status(409).json({
          success: false,
          message:
            "Cloud version changed. Synchronize first."
        });
      }

      res.json({
        success: true,
        checkpoint: entry
      });

    } catch {
      res.status(500).json({
        success: false,
        message: "Checkpoint save failed"
      });
    }
  }
);
// Unknown API routes
app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: "API route not found"
  });
});

// Production frontend
if (production) {
  app.use(express.static(dist, {
    setHeaders(res, file) {
      if (
        file.endsWith("sw.js") ||
        file.endsWith(".html")
      ) {
        res.setHeader("Cache-Control", "no-cache");
      }
    }
  }));

  app.get(/.*/, (req, res) => {
    if (
      !req.accepts("html") ||
      path.extname(req.path)
    ) {
      return res.sendStatus(404);
    }

    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(dist, "index.html"));
  });
}

// Safe error responses
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const status =
    err.status === 413 ? 413 :
    err.status === 400 ? 400 : 500;

  res.status(status).json({
    success: false,
    message: status === 500
      ? "Server error"
      : "Invalid request body"
  });
});
// ========================================
// START BACKEND SERVER
// ========================================

async function startServer() {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error("MONGODB_URI is required");
    }

    await mongoose.connect(process.env.MONGODB_URI);

    // Preserve existing workspace versions
    await Workspace.updateMany(
      {
        version: {
          $exists: false
        }
      },
      {
        $set: {
          version: 0
        }
      }
    );

    await Workspace.init();

    console.log(
      "MongoDB connected successfully"
    );

    console.log(
      "Workspace version protection enabled"
    );

    console.log(
      "Secure workspace access enabled"
    );

    app.listen(PORT, "0.0.0.0", () => {
      console.log(
        `Continuum backend running on http://localhost:${PORT}`
      );
    });

  } catch (error) {
    console.error(
      "Backend startup failed:",
      error.message
    );

    process.exit(1);
  }
}

startServer();