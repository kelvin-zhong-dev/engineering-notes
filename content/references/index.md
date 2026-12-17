---
title: 光模块协议资料
category: 参考资料/光模块协议
tags: [CMIS, SFF-8024, QSFP-DD, OSFP, QSFP, 硬件规范]
updated: 2026-12-17
description: CMIS、SFF-8024 与常用光模块硬件规范，提供版本信息和文档下载入口。
---
## 管理接口及编码规范

| 协议 | 版本 | 主要用途 | 文档 |
| --- | --- | --- | --- |
| CMIS | 5.4（2026-05） | Memory Map、模块及 Data Path 状态机、Application、CDB 等管理接口 | [PDF](https://www.oiforum.com/wp-content/uploads/OIF-CMIS-05.4.pdf) |
| CMIS Change Bars | 5.4（2026-05） | 查阅协议修订标记，辅助版本差异分析 | [PDF](https://www.oiforum.com/wp-content/uploads/OIF-CMIS-05.4-changebars.pdf) |
| SFF-8024 | 4.14（2026-06-04） | Identifier、Connector、Host Electrical Interface、Media Interface 等编码表 | [PDF](https://members.snia.org/document/dl/26423) |

CMIS 5.4 官方发布页：[CMIS 文档列表](https://www.oiforum.com/technical-work/implementation-agreements-ias/#management-interface-specifications)。若 PDF 直链不可用，可在此按协议名称查找。

SFF-8024 用于查询 CMIS Application 广告等字段涉及的接口编码，不替代 CMIS 的寄存器及状态机规范。

## 光模块硬件规范

| 规范 | 版本 | 主要用途 | 文档 |
| --- | --- | --- | --- |
| QSFP-DD / QSFP-DD800 / QSFP-DD1600 | 7.1（2024-06-25） | 电气与光学接口、引脚、电源、机械及散热要求 | [PDF（镜像）](https://www.optcore.net/wp-content/uploads/QSFP-DD-MSA-Hardware-Rev7.1.pdf) · [MSA 官网](https://www.qsfp-dd.com/) |
| OSFP / OSFP800 / OSFP1600 | 5.22（2025-08） | 模块和笼子尺寸、引脚、电源及热设计 | [PDF](https://osfpmsa.org/assets/pdf/OSFP_Module_Specification_Rev5_22.pdf) |
| OSFP-XD | 1.11（2025-11） | OSFP-XD 模块、连接器及电气机械要求 | [PDF](https://osfpmsa.org/assets/pdf/OSFP-XD_Specification_Rev1.11.pdf) |
| SFF-8665 | 2.0（2025-11-24） | QSFP 系列物理接口与低速电气、管理接口要求 | [PDF](https://members.snia.org/document/dl/25963) |
| SFF-8679 | — | QSFP 系列接触焊盘、电气、电源、ESD 与热特性 | [PDF](https://members.snia.org/document/dl/25969) |

其他版本：[OSFP MSA 规范列表](https://osfpmsa.org/specification.html) · [SNIA SFF 规范列表](https://www.snia.org/sff/specifications)。

## 固件开发查阅建议

- 管理寄存器、状态机、CDB：CMIS。
- Application 接口编码：SFF-8024。
- Reset、Low Power、Interrupt、供电和低速管理接口时序：对应封装的硬件规范。
- 选用协议版本时，以项目要求和正式文档为准。

> 文档入口整理于 2026-12-17。链接指向发布方或标注的镜像，文件由原站提供，不在本站重复存储。
