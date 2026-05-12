import { EventEmitter } from 'events';

/**
 * Card types for clinical examination results
 */
export enum CardType {
  BLOOD_ROUTINE = 'blood_routine',       // 血常规
  BIOCHEMISTRY = 'biochemistry',         // 生化检验
  IMAGING = 'imaging',                   // 影像检查（X光/CT/MRI）
  ECG = 'ecg',                           // 心电图
  URINE = 'urine',                       // 尿常规
  COAGULATION = 'coagulation',           // 凝血功能
  BLOOD_GAS = 'blood_gas',               // 血气分析
  INFECTION = 'infection',               // 感染指标
}

/**
 * Card rarity levels affect availability
 */
export enum CardRarity {
  COMMON = 'common',       // 普通（常见结果）
  UNCOMMON = 'uncommon',   // 不常见（异常值）
  RARE = 'rare',          // 稀有（危急值）
}

/**
 * Individual card interface
 */
export interface Card {
  id: string;
  type: CardType;
  name: string;
  description: string;
  rarity: CardRarity;
  // Result ranges based on card type
  resultRange: {
    normal: string;      // 正常值描述
    abnormal: string[];  // 异常值描述列表
    critical: string[];  // 危急值描述列表
  };
  clinicalSignificance: string;  // 临床意义
  cost: number;         // 消耗资源（金钱/时间）
  timeRequired: number; // 所需时间（分钟）
}

/**
 * Card draw result
 */
export interface CardDrawResult {
  card: Card;
  result: 'normal' | 'abnormal' | 'critical';
  resultText: string;
  timestamp: string;
}

/**
 * Random event for dice roller
 */
export interface RandomEvent {
  id: string;
  name: string;
  description: string;
  type: 'positive' | 'negative' | 'neutral';
  probability: number;  // 触发概率 0-1
  effect: {
    scoreModifier: number;
    timeModifier: number;
    message: string;
  };
}

/**
 * CardDeck class - manages drawing examination result cards
 */
export class CardDeck extends EventEmitter {
  private cards: Card[] = [];
  private drawPile: Card[] = [];
  private discardPile: Card[] = [];
  private isShuffled: boolean = false;

  constructor() {
    super();
    this.initializeDeck();
  }

  /**
   * Initialize the deck with all card types
   */
  private initializeDeck(): void {
    // Blood Routine Cards
    this.cards.push({
      id: 'blood_wbc',
      type: CardType.BLOOD_ROUTINE,
      name: '白细胞计数 (WBC)',
      description: '检测感染、炎症反应',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '4-10 x10^9/L',
        abnormal: ['WBC 12.5 x10^9/L（轻度升高）', 'WBC 15.8 x10^9/L（感染征象）', 'WBC 3.2 x10^9/L（偏低）'],
        critical: ['WBC 2.0 x10^9/L（粒细胞缺乏）', 'WBC 30.0 x10^9/L（白血病？）']
      },
      clinicalSignificance: '白细胞升高提示感染或炎症，降低需警惕骨髓抑制',
      cost: 30,
      timeRequired: 15
    });

    this.cards.push({
      id: 'blood_hgb',
      type: CardType.BLOOD_ROUTINE,
      name: '血红蛋白 (HGB)',
      description: '评估贫血程度',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '120-160 g/L（女）/ 130-175 g/L（男）',
        abnormal: ['HGB 95 g/L（轻度贫血）', 'HGB 75 g/L（中度贫血）', 'HGB 110 g/L（轻度偏低）'],
        critical: ['HGB 50 g/L（重度贫血）', 'HGB 180 g/L（血液浓缩）']
      },
      clinicalSignificance: '血红蛋白显著降低需警惕急性失血或慢性贫血',
      cost: 25,
      timeRequired: 10
    });

    this.cards.push({
      id: 'blood_platelet',
      type: CardType.BLOOD_ROUTINE,
      name: '血小板计数 (PLT)',
      description: '评估凝血功能',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '100-300 x10^9/L',
        abnormal: ['PLT 85 x10^9/L（轻度减少）', 'PLT 60 x10^9/L（血小板减少）'],
        critical: ['PLT 20 x10^9/L（危急值！严重出血风险）', 'PLT 600 x10^9/L（血小板增多）']
      },
      clinicalSignificance: '血小板显著降低需警惕出血风险，急查凝血功能',
      cost: 25,
      timeRequired: 10
    });

    // Biochemistry Cards
    this.cards.push({
      id: 'bio_glucose',
      type: CardType.BIOCHEMISTRY,
      name: '随机血糖 (GLU)',
      description: '评估血糖水平',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '3.9-11.1 mmol/L',
        abnormal: ['GLU 14.2 mmol/L（高血糖）', 'GLU 3.2 mmol/L（低血糖）'],
        critical: ['GLU 2.8 mmol/L（低血糖昏迷！）', 'GLU 33.0 mmol/L（高血糖高渗状态！）']
      },
      clinicalSignificance: '血糖危急值需立即处理，低血糖可致昏迷，高血糖需排除酮症',
      cost: 20,
      timeRequired: 10
    });

    this.cards.push({
      id: 'bio_creatinine',
      type: CardType.BIOCHEMISTRY,
      name: '肌酐 (Cr)',
      description: '评估肾功能',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '44-133 umol/L',
        abnormal: ['Cr 165 umol/L（肾功能轻度受损）', 'Cr 285 umol/L（肾功能明显受损）'],
        critical: ['Cr 650 umol/L（急性肾损伤！）', 'Cr 95 umol/L（需结合病史）']
      },
      clinicalSignificance: '肌酐显著升高需警惕急性肾损伤，评估尿量与液体平衡',
      cost: 35,
      timeRequired: 20
    });

    this.cards.push({
      id: 'bio_alt',
      type: CardType.BIOCHEMISTRY,
      name: '谷丙转氨酶 (ALT)',
      description: '评估肝功能',
      rarity: CardRarity.UNCOMMON,
      resultRange: {
        normal: '0-40 U/L',
        abnormal: ['ALT 85 U/L（轻度升高）', 'ALT 180 U/L（明显升高）'],
        critical: ['ALT 800 U/L（急性肝损伤！）']
      },
      clinicalSignificance: '转氨酶显著升高需警惕急性肝损伤，排查肝炎/药物性肝损',
      cost: 30,
      timeRequired: 15
    });

    this.cards.push({
      id: 'bio_k',
      type: CardType.BIOCHEMISTRY,
      name: '血钾 (K+)',
      description: '评估电解质平衡',
      rarity: CardRarity.UNCOMMON,
      resultRange: {
        normal: '3.5-5.3 mmol/L',
        abnormal: ['K+ 3.0 mmol/L（低钾血症）', 'K+ 6.2 mmol/L（高钾血症）'],
        critical: ['K+ 2.5 mmol/L（严重低钾！心律失常风险）', 'K+ 7.0 mmol/L（严重高钾！心跳骤停风险）']
      },
      clinicalSignificance: '血钾危急值需立即处理，ECG检查，紧急降钾或补钾',
      cost: 40,
      timeRequired: 15
    });

    this.cards.push({
      id: 'bio_troponin',
      type: CardType.BIOCHEMISTRY,
      name: '肌钙蛋白 (TnI/TnT)',
      description: '心肌损伤标志物',
      rarity: CardRarity.RARE,
      resultRange: {
        normal: '< 0.04 ng/mL',
        abnormal: ['TnI 0.15 ng/mL（可疑升高）', 'TnI 2.8 ng/mL（明显升高）'],
        critical: ['TnI > 10.0 ng/mL（急性心梗！）']
      },
      clinicalSignificance: '肌钙蛋白升高高度提示急性心肌梗死，需立即心电图和处理',
      cost: 120,
      timeRequired: 30
    });

    // ECG Cards
    this.cards.push({
      id: 'ecg_normal',
      type: CardType.ECG,
      name: '心电图 (ECG)',
      description: '评估心脏电活动',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '窦性心律，心率 60-100 bpm，无 ST-T 改变',
        abnormal: ['ECG：窦性心动过速，心率 105 bpm', 'ECG：ST 段压低 0.5mm', 'ECG：T 波倒置'],
        critical: ['ECG：ST 段抬高 0.2mV（心梗！立即心内科会诊）', 'ECG：室性早搏二联律', 'ECG：三度房室传导阻滞']
      },
      clinicalSignificance: '心电图 ST 段抬高需立即启动胸痛流程，呼叫心内科',
      cost: 50,
      timeRequired: 15
    });

    this.cards.push({
      id: 'ecg_arrhythmia',
      type: CardType.ECG,
      name: '心律失常分析',
      description: '分析心律失常类型',
      rarity: CardRarity.UNCOMMON,
      resultRange: {
        normal: '无明显异常',
        abnormal: ['房性早搏（偶发）', '室性早搏（偶发）', '心房颤动'],
        critical: ['尖端扭转型室速', '心室颤动（需除颤！）']
      },
      clinicalSignificance: '恶性心律失常需立即处理，评估血流动力学',
      cost: 60,
      timeRequired: 20
    });

    // Imaging Cards
    this.cards.push({
      id: 'img_xray_chest',
      type: CardType.IMAGING,
      name: '胸部 X 光 (CXR)',
      description: '评估肺部及心脏形态',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '双肺纹理清晰，心影正常，无胸腔积液',
        abnormal: ['CXR：双肺门影增浓（肺淤血？）', 'CXR：右肺野大片渗出影', 'CXR：心脏扩大'],
        critical: ['CXR：左侧白肺（大量胸腔积液？）', 'CXR：气胸（肺压缩 30%）']
      },
      clinicalSignificance: '胸片异常需结合临床，评估呼吸困难原因',
      cost: 80,
      timeRequired: 30
    });

    this.cards.push({
      id: 'img_ct_head',
      type: CardType.IMAGING,
      name: '头颅 CT',
      description: '评估颅内病变',
      rarity: CardRarity.UNCOMMON,
      resultRange: {
        normal: '颅内未见出血灶，脑实质密度正常',
        abnormal: ['CT：右侧基底节区梗死灶', 'CT：脑白质疏松'],
        critical: ['CT：左侧颞叶出血（约 15mL）', 'CT：中线结构右移 5mm']
      },
      clinicalSignificance: '脑出血需神经外科评估，梗死需评估溶栓时间窗',
      cost: 300,
      timeRequired: 45
    });

    this.cards.push({
      id: 'img_ct_abdo',
      type: CardType.IMAGING,
      name: '腹部 CT',
      description: '评估腹腔脏器病变',
      rarity: CardRarity.RARE,
      resultRange: {
        normal: '腹腔脏器未见明显异常，无游离气体/液体',
        abnormal: ['CT：胆囊结石，胆囊壁增厚', 'CT：阑尾增粗，周围渗出'],
        critical: ['CT：肝脾破裂？腹腔游离气体（消化道穿孔）', 'CT：胰腺肿胀，胰周渗出（急性胰腺炎）']
      },
      clinicalSignificance: '腹腔游离气体提示消化道穿孔，需紧急外科会诊',
      cost: 450,
      timeRequired: 60
    });

    // Urine Cards
    this.cards.push({
      id: 'urine_routine',
      type: CardType.URINE,
      name: '尿常规 (UR)',
      description: '评估泌尿系统及代谢状态',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '尿色淡黄，比重 1.010-1.025，蛋白(-)，糖(-)，酮体(-)',
        abnormal: ['UR：蛋白(++)', 'UR：糖(++)，酮体(+)', 'UR：潜血(++)，白细胞(+)'],
        critical: ['UR：酮体(++++)，葡萄糖(++++)（糖尿病酮症？）']
      },
      clinicalSignificance: '尿酮体阳性需警惕糖尿病酮症，结合血糖结果评估',
      cost: 25,
      timeRequired: 15
    });

    // Coagulation Cards
    this.cards.push({
      id: 'coag_pt_inr',
      type: CardType.COAGULATION,
      name: '凝血酶原时间 (PT/INR)',
      description: '评估凝血功能',
      rarity: CardRarity.UNCOMMON,
      resultRange: {
        normal: 'PT 11-15 秒，INR 0.8-1.2',
        abnormal: ['PT 18 秒，INR 1.5', 'PT 22 秒，INR 1.9'],
        critical: ['PT 35 秒，INR 3.5（严重凝血障碍！）']
      },
      clinicalSignificance: 'INR 显著升高需警惕凝血功能障碍，评估出血风险',
      cost: 60,
      timeRequired: 30
    });

    // Blood Gas Cards
    this.cards.push({
      id: 'bloodgas_ph',
      type: CardType.BLOOD_GAS,
      name: '动脉血气分析 (ABG)',
      description: '评估酸碱平衡与氧合状态',
      rarity: CardRarity.UNCOMMON,
      resultRange: {
        normal: 'pH 7.35-7.45，PaO2 80-100 mmHg，PaCO2 35-45 mmHg',
        abnormal: ['pH 7.32，PaO2 65 mmHg（I 型呼吸衰竭）', 'pH 7.48，PaCO2 25 mmHg（呼吸性碱中毒）'],
        critical: ['pH 7.1，PaCO2 60 mmHg（II 型呼吸衰竭合并酸中毒）', 'pH 7.25，BE -10（代谢性酸中毒）']
      },
      clinicalSignificance: '严重酸碱失衡需呼吸机支持或纠酸治疗',
      cost: 80,
      timeRequired: 20
    });

    // Infection Marker Cards
    this.cards.push({
      id: 'inf_crp',
      type: CardType.INFECTION,
      name: 'C 反应蛋白 (CRP)',
      description: '炎症反应标志物',
      rarity: CardRarity.COMMON,
      resultRange: {
        normal: '< 10 mg/L',
        abnormal: ['CRP 35 mg/L（轻度炎症）', 'CRP 120 mg/L（明显炎症）'],
        critical: ['CRP > 200 mg/L（严重感染/脓毒症？）']
      },
      clinicalSignificance: 'CRP 显著升高提示严重感染，需评估PCT及降钙素原',
      cost: 40,
      timeRequired: 20
    });

    this.cards.push({
      id: 'inf_pct',
      type: CardType.INFECTION,
      name: '降钙素原 (PCT)',
      description: '细菌感染标志物',
      rarity: CardRarity.UNCOMMON,
      resultRange: {
        normal: '< 0.05 ng/mL',
        abnormal: ['PCT 0.8 ng/mL（细菌感染可能）', 'PCT 5.0 ng/mL（脓毒症？）'],
        critical: ['PCT > 20 ng/mL（严重细菌感染/脓毒性休克）']
      },
      clinicalSignificance: 'PCT 显著升高需警惕脓毒症，根据体温/WBC综合评估',
      cost: 150,
      timeRequired: 30
    });

    // Initialize draw pile
    this.reset();
  }

  /**
   * Reset the deck to full draw pile
   */
  reset(): void {
    this.drawPile = [...this.cards];
    this.discardPile = [];
    this.isShuffled = false;
    this.shuffle();
  }

  /**
   * Shuffle the draw pile
   */
  shuffle(): void {
    for (let i = this.drawPile.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.drawPile[i], this.drawPile[j]] = [this.drawPile[j], this.drawPile[i]];
    }
    this.isShuffled = true;
    this.emit('shuffled', { remainingCards: this.drawPile.length });
  }

  /**
   * Draw a card from the deck
   */
  drawCard(): CardDrawResult | null {
    if (this.drawPile.length === 0) {
      // If draw pile is empty, shuffle discard pile back
      if (this.discardPile.length === 0) {
        this.emit('deckEmpty');
        return null;
      }
      this.drawPile = [...this.discardPile];
      this.discardPile = [];
      this.shuffle();
      this.emit('reshuffled');
    }

    const card = this.drawPile.pop()!;
    this.discardPile.push(card);

    // Determine result (normal, abnormal, critical) based on rarity
    const resultType = this.getRandomResultType(card.rarity);
    const resultText = this.getResultText(card, resultType);

    const drawResult: CardDrawResult = {
      card,
      result: resultType,
      resultText,
      timestamp: new Date().toISOString()
    };

    this.emit('cardDrawn', drawResult);
    return drawResult;
  }

  /**
   * Draw a specific type of card
   */
  drawCardByType(type: CardType): CardDrawResult | null {
    const availableCards = this.drawPile.filter(c => c.type === type);
    const discardCards = this.discardPile.filter(c => c.type === type);

    if (availableCards.length === 0 && discardCards.length === 0) {
      this.emit('noCardOfType', { type });
      return null;
    }

    // Try draw from draw pile first
    let cardIndex = availableCards.length > 0
      ? Math.floor(Math.random() * availableCards.length)
      : -1;

    let card: Card;
    if (cardIndex >= 0) {
      card = availableCards[cardIndex];
      const originalIndex = this.drawPile.indexOf(card);
      this.drawPile.splice(originalIndex, 1);
    } else {
      // Reshuffle discard pile and try again
      this.drawPile = [...this.discardPile.filter(c => c.type === type), ...this.drawPile.filter(c => c.type !== type)];
      this.discardPile = this.discardPile.filter(c => c.type !== type);
      this.shuffle();
      const filteredAvailable = this.drawPile.filter(c => c.type === type);
      if (filteredAvailable.length === 0) {
        return null;
      }
      card = filteredAvailable[Math.floor(Math.random() * filteredAvailable.length)];
      const originalIndex = this.drawPile.indexOf(card);
      this.drawPile.splice(originalIndex, 1);
    }

    this.discardPile.push(card);

    const resultType = this.getRandomResultType(card.rarity);
    const resultText = this.getResultText(card, resultType);

    const drawResult: CardDrawResult = {
      card,
      result: resultType,
      resultText,
      timestamp: new Date().toISOString()
    };

    this.emit('cardDrawn', drawResult);
    return drawResult;
  }

  /**
   * Get cards still in draw pile
   */
  getRemainingCards(): Card[] {
    return [...this.drawPile];
  }

  /**
   * Get cards that have been drawn
   */
  getDiscardedCards(): Card[] {
    return [...this.discardPile];
  }

  /**
   * Get deck size info
   */
  getDeckInfo(): { drawPile: number; discardPile: number; total: number } {
    return {
      drawPile: this.drawPile.length,
      discardPile: this.discardPile.length,
      total: this.cards.length
    };
  }

  /**
   * Private helper: determine result type based on rarity
   */
  private getRandomResultType(rarity: CardRarity): 'normal' | 'abnormal' | 'critical' {
    const random = Math.random();
    switch (rarity) {
      case CardRarity.COMMON:
        // 70% normal, 25% abnormal, 5% critical
        if (random < 0.70) return 'normal';
        if (random < 0.95) return 'abnormal';
        return 'critical';
      case CardRarity.UNCOMMON:
        // 40% normal, 45% abnormal, 15% critical
        if (random < 0.40) return 'normal';
        if (random < 0.85) return 'abnormal';
        return 'critical';
      case CardRarity.RARE:
        // 15% normal, 50% abnormal, 35% critical
        if (random < 0.15) return 'normal';
        if (random < 0.65) return 'abnormal';
        return 'critical';
    }
  }

  /**
   * Private helper: get result text based on card and result type
   */
  private getResultText(card: Card, resultType: 'normal' | 'abnormal' | 'critical'): string {
    switch (resultType) {
      case 'normal':
        return `${card.name}: ${card.resultRange.normal}`;
      case 'abnormal':
        const abnormalOptions = card.resultRange.abnormal;
        return abnormalOptions[Math.floor(Math.random() * abnormalOptions.length)];
      case 'critical':
        const criticalOptions = card.resultRange.critical;
        return criticalOptions[Math.floor(Math.random() * criticalOptions.length)];
    }
  }
}

/**
 * DiceRoller class - manages dice rolling for random events
 */
export class DiceRoller extends EventEmitter {
  private events: RandomEvent[] = [];

  constructor() {
    super();
    this.initializeEvents();
  }

  /**
   * Initialize random events pool
   */
  private initializeEvents(): void {
    // Positive events
    this.events.push({
      id: 'event_good_diagnosis',
      name: '诊断灵感',
      description: '突发奇想，想到了正确的诊断方向',
      type: 'positive',
      probability: 0.15,
      effect: {
        scoreModifier: 20,
        timeModifier: 0,
        message: '你突然想到了关键诊断线索！'
      }
    });

    this.events.push({
      id: 'event_lucky_test',
      name: '幸运检查',
      description: '原本需要时间的检查突然出结果了',
      type: 'positive',
      probability: 0.12,
      effect: {
        scoreModifier: 10,
        timeModifier: -5,  // 节省时间
        message: '检查科室加班加点，报告提前出来了！'
      }
    });

    this.events.push({
      id: 'event_expert_consult',
      name: '专家会诊',
      description: '资深专家恰好有空，提供了关键建议',
      type: 'positive',
      probability: 0.10,
      effect: {
        scoreModifier: 15,
        timeModifier: 0,
        message: '主任恰好路过，给了你关键提示！'
      }
    });

    this.events.push({
      id: 'event_patient_stable',
      name: '病情稳定',
      description: '患者情况暂时稳定，争取了更多时间',
      type: 'positive',
      probability: 0.08,
      effect: {
        scoreModifier: 5,
        timeModifier: 10,  // 增加可用时间
        message: '经过初步处理，患者症状稍缓解！'
      }
    });

    // Negative events
    this.events.push({
      id: 'event_equipment_down',
      name: '设备故障',
      description: '关键检查设备突发故障',
      type: 'negative',
      probability: 0.08,
      effect: {
        scoreModifier: 0,
        timeModifier: 15,  // 浪费时间
        message: 'CT 机突发故障，工程师说要 2 小时后才能修好！'
      }
    });

    this.events.push({
      id: 'event_lab_delay',
      name: '检验延误',
      description: '检验科样本堆积，结果延迟发布',
      type: 'negative',
      probability: 0.10,
      effect: {
        scoreModifier: -5,
        timeModifier: 10,
        message: '生化室样本量大，结果要推迟 30 分钟发布...'
      }
    });

    this.events.push({
      id: 'event_language_barrier',
      name: '沟通障碍',
      description: '患者家属对治疗方案不理解，浪费沟通时间',
      type: 'negative',
      probability: 0.08,
      effect: {
        scoreModifier: 0,
        timeModifier: 8,
        message: '家属追问了三遍用药风险，解释了半小时才理解...'
      }
    });

    this.events.push({
      id: 'event_complication',
      name: '突发并发症',
      description: '患者突然出现新的症状',
      type: 'negative',
      probability: 0.07,
      effect: {
        scoreModifier: -10,
        timeModifier: 5,
        message: '患者突然出现呕血，需要紧急处理！'
      }
    });

    this.events.push({
      id: 'event_records_slow',
      name: '病历调取慢',
      description: '历史病历调取耗时比预期长',
      type: 'negative',
      probability: 0.06,
      effect: {
        scoreModifier: 0,
        timeModifier: 10,
        message: '信息科说历史病历在归档中，预计还要 20 分钟...'
      }
    });

    // Neutral events
    this.events.push({
      id: 'event_colleague_help',
      name: '同事协助',
      description: '同事帮忙分担了一部分工作',
      type: 'neutral',
      probability: 0.10,
      effect: {
        scoreModifier: 5,
        timeModifier: -5,
        message: '同事接手了你的交班记录撰写，省了 5 分钟！'
      }
    });

    this.events.push({
      id: 'event_system_slow',
      name: '系统卡顿',
      description: '工作站系统响应缓慢',
      type: 'neutral',
      probability: 0.12,
      effect: {
        scoreModifier: 0,
        timeModifier: 3,
        message: 'HIS 系统卡了 3 分钟才恢复...'
      }
    });

    this.events.push({
      id: 'event_phone_interrupted',
      name: '电话中断',
      description: '突然接到其他部门电话',
      type: 'neutral',
      probability: 0.10,
      effect: {
        scoreModifier: 0,
        timeModifier: 5,
        message: '医务科电话通知下午有检查，只能先暂停当前操作...'
      }
    });
  }

  /**
   * Roll the dice and potentially trigger an event
   */
  roll(): RandomEvent | null {
    // Calculate total probability weight
    const totalWeight = this.events.reduce((sum, e) => sum + e.probability, 0);
    const roll = Math.random() * totalWeight;

    let cumulative = 0;
    for (const event of this.events) {
      cumulative += event.probability;
      if (roll <= cumulative) {
        // Event triggered!
        this.emit('eventTriggered', event);
        return event;
      }
    }

    this.emit('noEvent');
    return null;
  }

  /**
   * Force trigger a specific event type
   */
  triggerEvent(eventId: string): RandomEvent | null {
    const event = this.events.find(e => e.id === eventId);
    if (event) {
      this.emit('eventTriggered', event);
    }
    return event || null;
  }

  /**
   * Get all available events
   */
  getAllEvents(): RandomEvent[] {
    return [...this.events];
  }

  /**
   * Get events by type
   */
  getEventsByType(type: 'positive' | 'negative' | 'neutral'): RandomEvent[] {
    return this.events.filter(e => e.type === type);
  }

  /**
   * Check if specific event type occurs
   */
  checkEvent(type: 'positive' | 'negative' | 'neutral'): RandomEvent | null {
    const filteredEvents = this.events.filter(e => e.type === type);
    if (filteredEvents.length === 0) return null;

    const totalWeight = filteredEvents.reduce((sum, e) => sum + e.probability, 0);
    const roll = Math.random() * totalWeight;

    let cumulative = 0;
    for (const event of filteredEvents) {
      cumulative += event.probability;
      if (roll <= cumulative) {
        return event;
      }
    }
    return null;
  }
}

// Export singleton instances
export const cardDeck = new CardDeck();
export const diceRoller = new DiceRoller();