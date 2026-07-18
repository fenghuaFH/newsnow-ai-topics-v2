import process from "node:process"
import { join } from "node:path"
import viteNitro from "vite-plugin-with-nitro"
import { RollopGlob } from "./tools/rollup-glob"
import { projectDir } from "./shared/dir"

const baseOption: Parameters<typeof viteNitro>[0] = {
  experimental: {
    database: true,
  },
  rollupConfig: {
    plugins: [RollopGlob()],
  },
  sourceMap: false,
  database: {
    default: {
      connector: "better-sqlite3",
    },
  },
  devDatabase: {
    default: {
      connector: "better-sqlite3",
    },
  },
  imports: {
    dirs: ["server/utils", "shared"],
  },
  preset: "node-server",
  alias: {
    "@shared": join(projectDir, "shared"),
    "#": join(projectDir, "server"),
  },
}

// 在函数内部读取环境变量，确保 dotenv 已加载 .env.server
function resolveNitroOption() {
  const nitroOption = { ...baseOption }

  if (process.env.VERCEL) {
    // Vercel 部署：使用 vercel preset（Node.js runtime，支持 pg 库）
    nitroOption.preset = "vercel"
    if (process.env.NEON_DATABASE_URL) {
      // 配合 Neon Postgres 作为数据库后端
      nitroOption.database = {
        default: {
          connector: "postgresql",
          options: {
            url: process.env.NEON_DATABASE_URL,
          },
        },
      }
      nitroOption.devDatabase = {
        default: {
          connector: "postgresql",
          options: {
            url: process.env.NEON_DATABASE_URL,
          },
        },
      }
    } else {
      // 未配置 Neon 时，Vercel 上不启用数据库
      nitroOption.database = undefined
    }
  } else if (process.env.NEON_DATABASE_URL) {
    // 非 Vercel 环境但配置了 Neon：使用 Neon Postgres
    nitroOption.database = {
      default: {
        connector: "postgresql",
        options: {
          url: process.env.NEON_DATABASE_URL,
        },
      },
    }
    nitroOption.devDatabase = {
      default: {
        connector: "postgresql",
        options: {
          url: process.env.NEON_DATABASE_URL,
        },
      },
    }
  } else if (process.env.CF_PAGES) {
    nitroOption.preset = "cloudflare-pages"
    nitroOption.unenv = {
      alias: {
        "safer-buffer": "node:buffer",
      },
    }
    nitroOption.database = {
      default: {
        connector: "cloudflare-d1",
        options: {
          bindingName: "NEWSNOW_DB",
        },
      },
    }
  } else if (process.env.BUN) {
    nitroOption.preset = "bun"
    nitroOption.database = {
      default: {
        connector: "bun-sqlite",
      },
    }
  }

  return nitroOption
}

export default function () {
  return viteNitro(resolveNitroOption())
}
