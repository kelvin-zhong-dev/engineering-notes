---
title: I2C 配置 1 MHz 实测约 892 kHz
category: 外设与通信/I2C
tags: [GD32, I2C]
status: investigating
updated: 2026-12-16
description: 待补充记录：理论时钟与示波器测得的频率存在差异。
---
## 背景

曾遇到 GD32 I2C 目标频率 1 MHz，实际约 892 kHz 的情况。

## 待核实

- I2C 实际内核时钟。
- 滤波与同步延迟。
- 拉升时间与总线负载。
- 手册规定的高低电平计时方式。

> 此条为根据已讨论问题建立的待完善记录；当前真实解决状态需确认。
