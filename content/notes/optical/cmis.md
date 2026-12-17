---
title: CMIS 应用选择与 Data Path
category: 光模块/CMIS 协议
tags: [CMIS, DSP, DataPath]
updated: 2026-12-16
description: 区分模块支持的应用、Host 选择和实际数据路径配置。
---
## Application 的作用

CMIS Application 广告描述模块支持的 Host 与 Media 接口组合，以及相关的 Lane 数量等能力。Host 需要根据接口配置选择合适的应用，不能仅依据总速率推断数据路径结构。

## Data Path

Data Path 是模块中一组相关的 Host Lane 与 Media Lane 所形成的功能路径。总带宽相同的配置可能具有不同的数据路径组织。

例如 1×800G 和 4×200G 的总带宽都是 800G，但逻辑接口组织不同。是否能实际建立链路取决于双方接口模式、协议和模块实现。

## 固件关注点

- Application 广告与实际支持能力一致。
- Staged Control Set 与 Active Control Set 的状态区分清楚。
- 根据应用选择更新数据路径配置，并上报配置结果。
- 具体寄存器与状态转换遵循所采用的 CMIS 版本。

> 本篇为概念性学习笔记，具体位定义与控制时序应以正式协议为准。
