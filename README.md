# 枝联 · FileRelations

在 Windows 上浏览文件夹，用有向关系连接文件和目录，给项目写多条备注。可以从选中项查看局部图，也可以在全局图里按关系类型筛选。原文件保留在原来的位置。

**两台电脑用 Git 同步程序源码，同一块移动硬盘携带便携资料库。** 克隆仓库得到的是程序和开发环境配置。本机库、移动盘索引、关系、备注、缓存和离线包均独立于 Git。

## 新电脑第一次开发

使用 Windows x64、Git 和 Node.js 24.x（含 npm）。建议把工程克隆到本机可写的 NTFS 目录，放在资料库之外。下面的 PowerShell 命令从你选定的开发目录执行。

```powershell
git clone https://github.com/Sanqiuzhiji/FileRelations.git
cd FileRelations
npm.cmd ci
npm.cmd run check
npm.cmd start
```

首次安装和首次启动需联网获取依赖及 Electron 运行环境。`npm.cmd start` 会先从 `src/app.tsx` 构建根目录的 `app.js` 和 `app.css`。安装好依赖后也可以双击「启动枝联.cmd」。[操作说明](使用说明.md)涵盖目录浏览、选取关联目标、全局图与备注。

接入已经建库的硬盘后，查看底栏里的「便携资料库」和盘符。如果启动时没接盘，接入后点击「最近打开」或导入盘上的资料文件夹。枝联读取卷根的库标识，按当前盘符解析相对路径。已有库无需再次迁移。首次扫描大目录可能需要一些时间。

## 从一台电脑换到另一台

| 时机 | 操作 |
| --- | --- |
| 开始工作 | 退出旧版应用，执行 `git status -sb`。工作区干净时执行 `git pull --ff-only`，查看 `git log -3 --oneline`。 |
| 依赖有变化 | 在项目根目录重新执行 `npm.cmd ci`。平时执行 `npm.cmd start` 即可。 |
| 修复问题 | 用 `work/` 内的样例复现。完成后运行 `npm.cmd run check` 和相关专项测试。 |
| 交接改动 | 只暂存本次需要的文件，用 `git diff --cached --stat` 和 `git diff --cached` 检查，再提交和推送。在另一台开始前确认提交已推到远端。 |

如果 `pull --ff-only` 失败，先看 `git status` 和 `git log --oneline --left-right HEAD...origin/main`，保留两边提交再处理分歧。未提交的修改、暂存栈和仅存在于本地的分支不会随另一台的 pull 带过去。跨设备未完成的工作可以推到以任务命名的分支，另一台用 `git fetch origin` 后切到同一分支。

## 给 Codex 的交接提示词

在另一台电脑用 Codex 打开克隆后的工程目录。项目约定在 [AGENTS.md](AGENTS.md)，遇到问题可以直接复制下面这段，并补上出现问题时的操作。

> 请先读 AGENTS.md，检查当前分支、工作区和远端进度，保留我已有的本地改动。问题发生在【文件夹 / 关系图 / 备注 / 便携盘】，复现步骤是【填操作】，预期【填结果】，实际【填现象】。请在 work/ 创建最小样例复现，修复后运行相关测试，说明修改与验证结果。需要真实资料库才能继续时，先说明具体原因。只有我要求提交或推送时再执行。

## 测试与打包

| 命令 | 验证内容 |
| --- | --- |
| `npm.cmd run check` | TypeScript 类型检查、界面构建、NTFS 身份追踪和替换恢复 |
| `npm.cmd run test:ui` | 构建后在有桌面的 Windows 中运行。使用独立数据库和样例，检查选取目标、关系图、备注、移动、重启与右键启动参数。截图和日志在 `work/ui-*/`。 |
| `npm.cmd run test:portable` | 在 `work/` 创建样例，用 Windows `subst` 临时映射空闲的 T: 和 U:，核对嵌套目录合并、换盘符、写入和改名。两盘符需空闲。 |

`tests/verify-drive.cjs`、`tests/disk-desktop.cjs` 是会扫描实际卷并更新索引的维护工具，要求显式确认参数。日常开发使用上述隔离测试。

在完成构建并至少运行过一次应用后，用 PowerShell 7 执行 `& .\build-notebook.ps1` 可创建独立 Windows 离线包。脚本采用文件白名单，已有同名包时会停止。右键菜单需要在每台电脑分别按需运行 `& .\右键菜单.ps1`，移除时附加 `-Remove`。移动工程前先从旧位置移除菜单。

## 数据在哪里

| 项目 | 保存位置 |
| --- | --- |
| 普通本地库 | 当前程序目录的 `data/catalog.sqlite`，仅属于这台电脑 |
| 便携资料库 | 移动盘根目录的 `.FileRelations/`，含标记、数据库和备份 |
| 构建和测试 | 根目录的 `app.js`、`app.css`、`work/` 和 `.cache/`，可重新生成 |

保留本机原工程内的 `data/`。如需备份，退出应用后分别复制整个数据目录。换设备前退出应用并安全弹出硬盘。换盘符与复制到另一块硬盘是两种操作，卷身份校验会拦截不匹配的库。详见[便携资料库说明](便携资料库说明.txt)。
