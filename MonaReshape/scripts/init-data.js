// Explicit first setup for a new machine. Never replace an existing archive.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const dir = path.join(root, 'data')
const missing = ['snapshot', 'old'].filter(name => !fs.existsSync(path.join(dir, name + '.json')))
if (missing.length && ['snapshot.json', 'old.json', 'desktop-profile'].some(f => fs.existsSync(path.join(root, f)))) {
  throw Error('发现旧版用户数据，请先完整迁移。')
}
if (missing.length && fs.existsSync(dir) && fs.readdirSync(dir).length) {
  throw Error('数据目录已有存档。请先核对备份，不自动填补缺失文件。')
}
fs.mkdirSync(dir, { recursive: true })
for (const name of missing) {
  fs.copyFileSync(path.join(root, 'config', name + '.example.json'),
    path.join(dir, name + '.json'), fs.constants.COPYFILE_EXCL)
}
console.log(missing.length ? '已初始化空账号，请导入仓库并创建预设。' : '已保留现有数据。')
