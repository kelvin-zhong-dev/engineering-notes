---
title: Bootloader 跳转 APP 排查思路
category: 嵌入式开发/Bootloader
tags: [Cortex-M, STM32, GD32]
updated: 2026-12-16
description: 从向量表、栈指针到中断和外设状态，定位跳转后异常。
---
## 检查向量表

确认 APP 链接地址正确，初始 MSP 指向有效 RAM，Reset Handler 指向有效代码地址，并满足 Cortex-M Thumb 状态要求。

## 跳转前检查

- 禁止或妥善处理仍在运行的中断。
- 停止 Bootloader 使用的 SysTick 和 DMA 等资源。
- 根据应用约定复位外设或明确传递外设状态。
- 配置正确的向量表地址（适用支持 VTOR 的内核）。
- 使用适合目标工具链的跳转实现，避免修改 MSP 后继续依赖旧栈。

## 调试流程

```mermaid
flowchart TD
 A[APP 单独运行是否正常] --> B{向量表和 MSP 有效?}
 B -->|否| C[检查链接脚本]
 B -->|是| D[检查中断与外设遗留状态]
 D --> E[验证 Reset Handler 执行]
```

## 注意事项

系统复位和直接跳转并不等价。实际实现需考虑芯片的安全域、内存映射、时钟以及启动约定。
