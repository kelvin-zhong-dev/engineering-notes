---
title: ADC 采样时间计算
category: 外设与通信/ADC
tags: [ADC, GD32, STM32]
updated: 2026-12-16
description: 从 RC 充电模型理解采样周期选择，以及内部通道的最小采样时间。
---
## 采样原理

ADC 在采样阶段将输入电压连接到内部采样电容。采样开关闭合后，电容通过信号源阻抗和开关电阻充电，因此采样时间过短会产生建立误差。

![ADC 简化输入等效电路](assets/adc-circuit.svg)

## 采样时间计算

假设信号发生满量程阶跃，且仅考虑一阶 RC 建立误差。对于 N 位 ADC，若目标误差不超过半个 LSB：

$$
t_s \geq (N+1)\ln(2)(R_{source}+R_{switch})C_{sample}
$$

采样时间与 ADC 时钟及采样周期数的关系：

$$
t_s = \frac{N_{cycles}}{f_{ADC}}
$$

| 参数 | 含义 | 单位 |
| --- | --- | --- |
| Rsource | 外部信号源等效阻抗 | Ω |
| Rswitch | 内部采样开关电阻 | Ω |
| Csample | 采样电容 | pF |
| N | ADC 分辨率 | bit |

> 这是简化的建立时间模型，不代替芯片数据手册规定的最小采样时间。

## 内部通道

VREFINT 和温度传感器等内部通道通常有单独的最小稳定时间要求。应查阅具体芯片数据手册，而不是直接套用外部通道的 RC 参数。

以要求至少 3 μs、ADC 时钟 20 MHz 为假设示例：

$$
N_{cycles} \geq 3\times 20=60
$$

选择芯片实际支持且不小于 60 cycles 的采样档位。

## 选型流程

```mermaid
flowchart TD
 A[确认 ADC 时钟与分辨率] --> B[查阅通道最小采样时间]
 B --> C[估算源阻抗和 RC 建立时间]
 C --> D[选择满足约束的采样周期]
 D --> E[对比实测结果并验证]
```

## C 语言示例

以下函数仅计算时间，不依赖具体 HAL：

```c
#include <stdint.h>

float adc_sample_time_us(float cycles, uint32_t adc_clock_hz)
{
    if (adc_clock_hz == 0U)
    {
        return 0.0f;
    }

    return cycles * 1000000.0f / (float)adc_clock_hz;
}
```

## 关联工具

使用站内的 [ADC 采样时间计算器](#tool/adc) 验证采样时间及 RC 建立要求。
