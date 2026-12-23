# 05 gitflow 规范

## 分支模型

```
main         ──●──────────────●────────●──  (仅 PR 合入)
                ╲            ╱          ╱
dev           ───●──●──●──●─────────────●──
                   ╲╱  ╲╱  ╲╱
feature/x      ───●──  ●──  ●──
```

- **main**：生产分支。**不允许直接修改、提交、推送**；只接受来自 dev 的 PR 合并。远程仓库同时开启分支保护：禁止删除、禁止直推、合并必须 PR。
- **dev**：集成分支。所有 feature 合并到此，验收后通过 PR 合入 main。
- **feature/***：任务分支。命名 `feature/<task-name>`，从 dev 拉出，完成即合回 dev。

## 强制规则

1. 任何 task 开发前，先从 `dev` 新建对应 feature 分支：
   ```bash
   git checkout dev && git pull && git checkout -b feature/<task>
   ```
2. 在 feature 分支内提交，提交信息遵循 `feat: / fix: / docs: / chore: / test: / build:` 前缀。
3. feature 完成、测试通过后合回 dev，使用 `--no-ff` 保留分支历史：
   ```bash
   git checkout dev && git merge --no-ff feature/<task> -m "merge: feature/<task>"
   ```
4. dev 验收通过后推送并提 PR 合入 main；main 不接收直接推送。
5. 禁止 `git push --force` 到 dev/main；禁止在 main 上执行任何写操作。

## 远程仓库配置（main 分支保护）

- Require a pull request before merging
- Do not allow bypassing the above settings
- Do not allow force pushes
- Do not allow deletions

证据归档于 `docs/evidence/`。

## Agent 约定
本项目的 Agent 严格执行上述流程：每个 Task 一个 feature 分支，合回 dev 后保持可启动；main 只在最终 PR 时变。
