import fs from 'fs';
import path from 'path';

export interface DecisionTreeNode {
  id: string;
  description: string;
  options: DecisionOption[];
  timeLimit: number;
  score: number;
  nextNodes: string[];
  isEndNode: boolean;
  narrative?: string;
}

export interface DecisionOption {
  id: string;
  text: string;
  isCorrect: boolean;
  scoreModifier: number;
  feedback: string;
  nextNodeId?: string;
}

export interface CaseData {
  id: string;
  title: string;
  category: string;
  difficulty: 'easy' | 'normal' | 'hard';
  description: string;
  nodes: DecisionTreeNode[];
  rootNodeId: string;
}

export interface ParseResult {
  success: boolean;
  caseData?: CaseData;
  error?: string;
}

export class CaseParser {
  private nodes: Map<string, DecisionTreeNode> = new Map();
  private rootNodeId: string = '';

  parseCaseFromJSON(json: object): ParseResult {
    try {
      const data = json as any;

      if (!data.id || !data.title || !data.nodes || !Array.isArray(data.nodes)) {
        return { success: false, error: 'Invalid case structure: missing id, title, or nodes' };
      }

      if (data.nodes.length === 0) {
        return { success: false, error: 'Case must have at least one node' };
      }

      this.nodes.clear();
      this.rootNodeId = '';

      for (const node of data.nodes) {
        if (!node.id || !node.description) {
          return { success: false, error: `Node missing id or description: ${JSON.stringify(node)}` };
        }

        const treeNode: DecisionTreeNode = {
          id: node.id,
          description: node.description,
          options: (node.options || []).map((opt: any) => ({
            id: opt.id || `opt-${Math.random().toString(36).substr(2, 9)}`,
            text: opt.text || '',
            isCorrect: opt.isCorrect || false,
            scoreModifier: opt.scoreModifier || 0,
            feedback: opt.feedback || '',
            nextNodeId: opt.nextNodeId
          })),
          timeLimit: node.timeLimit || 60,
          score: node.score || 10,
          nextNodes: node.nextNodes || [],
          isEndNode: node.isEndNode || false,
          narrative: node.narrative
        };

        this.nodes.set(node.id, treeNode);
      }

      this.rootNodeId = data.rootNodeId || data.nodes[0].id;

      const tree = this.buildDecisionTree();
      const validation = this.validateTree(tree);

      if (!validation.valid) {
        return { success: false, error: validation.error };
      }

      const caseData: CaseData = {
        id: data.id,
        title: data.title,
        category: data.category || 'general',
        difficulty: data.difficulty || 'normal',
        description: data.description || '',
        nodes: Array.from(this.nodes.values()),
        rootNodeId: this.rootNodeId
      };

      return { success: true, caseData };
    } catch (error) {
      return { success: false, error: `Parse error: ${(error as Error).message}` };
    }
  }

  parseCaseFromFile(filePath: string): ParseResult {
    try {
      if (!fs.existsSync(filePath)) {
        return { success: false, error: `File not found: ${filePath}` };
      }

      const content = fs.readFileSync(filePath, 'utf-8');
      const json = JSON.parse(content);
      return this.parseCaseFromJSON(json);
    } catch (error) {
      if ((error as any).code === 'ENOENT') {
        return { success: false, error: `File not found: ${filePath}` };
      }
      return { success: false, error: `Failed to read file: ${(error as Error).message}` };
    }
  }

  buildDecisionTree(nodes?: DecisionTreeNode[]): { nodes: Map<string, DecisionTreeNode>; rootNodeId: string } {
    if (nodes) {
      this.nodes.clear();
      for (const node of nodes) {
        this.nodes.set(node.id, node);
      }
      this.rootNodeId = nodes.length > 0 ? nodes[0].id : '';
    }

    return {
      nodes: new Map(this.nodes),
      rootNodeId: this.rootNodeId
    };
  }

  validateTree(tree: { nodes: Map<string, DecisionTreeNode>; rootNodeId: string }): { valid: boolean; error?: string } {
    const { nodes, rootNodeId } = tree;

    if (!rootNodeId) {
      return { valid: false, error: 'No root node defined' };
    }

    if (!nodes.has(rootNodeId)) {
      return { valid: false, error: `Root node "${rootNodeId}" not found in nodes` };
    }

    const visited = new Set<string>();
    const queue: string[] = [rootNodeId];

    while (queue.length > 0) {
      const nodeId = queue.shift()!;

      if (visited.has(nodeId)) {
        continue;
      }
      visited.add(nodeId);

      const node = nodes.get(nodeId);
      if (!node) {
        return { valid: false, error: `Node "${nodeId}" referenced but not found` };
      }

      for (const nextId of node.nextNodes) {
        if (!nodes.has(nextId)) {
          return { valid: false, error: `Node "${nodeId}" references non-existent node "${nextId}"` };
        }
        if (!visited.has(nextId)) {
          queue.push(nextId);
        }
      }

      for (const option of node.options) {
        if (option.nextNodeId) {
          if (!nodes.has(option.nextNodeId)) {
            return { valid: false, error: `Option in node "${nodeId}" references non-existent node "${option.nextNodeId}"` };
          }
          if (!visited.has(option.nextNodeId)) {
            queue.push(option.nextNodeId);
          }
        }
      }
    }

    let hasEndNode = false;
    for (const node of nodes.values()) {
      if (node.isEndNode) {
        hasEndNode = true;
        break;
      }
    }

    if (!hasEndNode) {
      return { valid: false, error: 'Decision tree must have at least one end node' };
    }

    return { valid: true };
  }

  getNode(nodeId: string): DecisionTreeNode | undefined {
    return this.nodes.get(nodeId);
  }

  getNextNodes(nodeId: string): DecisionTreeNode[] {
    const node = this.nodes.get(nodeId);
    if (!node) return [];
    return node.nextNodes.map(id => this.nodes.get(id)).filter((n): n is DecisionTreeNode => n !== undefined);
  }

  getOptions(nodeId: string): DecisionOption[] {
    const node = this.nodes.get(nodeId);
    return node ? node.options : [];
  }
}

export function createSampleCases(): { acuteAbdomen: object; heartAttack: object; pneumonia: object } {
  return {
    acuteAbdomen: {
      id: 'acute-abdomen',
      title: '急性腹痛',
      category: 'digestive',
      difficulty: 'easy',
      description: '患者因突发腹痛急诊入院，需要在限定时间内做出诊断和治疗决策',
      rootNodeId: 'node-1',
      nodes: [
        {
          id: 'node-1',
          description: '患者男性，45岁，因"突发上腹痛2小时"急诊入院。疼痛剧烈，呈持续性刀割样，向后背放射。查体：神志清楚痛苦面容，血压100/60mmHg，心率110次/分，腹肌紧张，上腹部压痛明显。',
          options: [
            { id: 'opt-1', text: '立即抽血查血常规、淀粉酶、脂肪酶，建立静脉通道', isCorrect: true, scoreModifier: 10, feedback: '正确！第一时间建立静脉通道和抽血检查是急性腹痛的规范处理' },
            { id: 'opt-2', text: '直接行腹部CT检查', isCorrect: false, scoreModifier: -5, feedback: '不合适，急性腹痛应先完善实验室检查' },
            { id: 'opt-3', text: '先口服止痛药缓解疼痛', isCorrect: false, scoreModifier: -10, feedback: '错误！未明确诊断前使用止痛药可能掩盖病情' },
            { id: 'opt-4', text: '观察30分钟后复诊', isCorrect: false, scoreModifier: -8, feedback: '不合适，急性腹痛需及时处理' }
          ],
          timeLimit: 60,
          score: 10,
          nextNodes: ['node-2'],
          isEndNode: false
        },
        {
          id: 'node-2',
          description: '实验室回报：血常规WBC 15×10⁹/L，淀粉酶 280U/L（正常<100），脂肪酶 320U/L（正常<60）。血气分析pH 7.3。',
          options: [
            { id: 'opt-1', text: '诊断急性胰腺炎，给予禁食、胃肠减压、奥美拉唑、生长抑素', isCorrect: true, scoreModifier: 15, feedback: '正确！根据检验结果和临床表现，急性胰腺炎诊断明确' },
            { id: 'opt-2', text: '继续观察，2小时后再复查血常规', isCorrect: false, scoreModifier: -8, feedback: '不合适，检验结果提示急性胰腺炎' },
            { id: 'opt-3', text: '给予抗生素治疗', isCorrect: false, scoreModifier: -5, feedback: '急性胰腺炎以保守治疗为主，轻症无需立即抗生素' }
          ],
          timeLimit: 90,
          score: 15,
          nextNodes: ['node-3'],
          isEndNode: false
        },
        {
          id: 'node-3',
          description: '治疗6小时后患者腹痛未缓解，并出现发热38.5℃，心率130次/分，呼吸急促25次/分，血压90/55mmHg。',
          options: [
            { id: 'opt-1', text: '考虑重症胰腺炎伴休克，快速补液扩容，转ICU', isCorrect: true, scoreModifier: 20, feedback: '正确！出现血流动力学不稳定需转入ICU加强监护' },
            { id: 'opt-2', text: '加大生长抑素剂量，继续保守治疗', isCorrect: false, scoreModifier: -10, feedback: '不合适，出现休克需积极液体复苏' },
            { id: 'opt-3', text: '急诊手术探查', isCorrect: false, scoreModifier: -8, feedback: '胰腺炎手术适应症需严格把握' }
          ],
          timeLimit: 60,
          score: 20,
          nextNodes: ['node-4'],
          isEndNode: false
        },
        {
          id: 'node-4',
          description: 'ICU复苏后生命体征一过性稳定，但患者仍持续发热，腹部CT显示胰腺坏死范围>50%，血钙1.8mmol/L。',
          options: [
            { id: 'opt-1', text: '诊断重症急性胰腺炎伴胰腺坏死，继续ICU治疗，适时考虑介入穿刺引流', isCorrect: true, scoreModifier: 15, feedback: '正确！重症胰腺炎伴坏死需内外科协作处理' },
            { id: 'opt-2', text: '立即开腹手术清除坏死组织', isCorrect: false, scoreModifier: -15, feedback: '胰腺坏死手术时机需慎重，过早手术会增加并发症' },
            { id: 'opt-3', text: '转普通病房继续保守治疗', isCorrect: false, scoreModifier: -10, feedback: '不合适，坏死性胰腺炎需ICU监护' }
          ],
          timeLimit: 90,
          score: 20,
          nextNodes: ['node-5'],
          isEndNode: false
        },
        {
          id: 'node-5',
          description: '经过10天重症监护，患者病情逐渐稳定，体温正常，可进流质饮食。',
          options: [
            { id: 'opt-1', text: '继续逐步过渡饮食，监测引流液和腹部体征，择期复查CT', isCorrect: true, scoreModifier: 10, feedback: '正确！病情稳定后逐步恢复饮食，择期评估胰腺坏死范围' },
            { id: 'opt-2', text: '立即出院门诊随访', isCorrect: false, scoreModifier: -8, feedback: '过早出院可能遗漏并发症' },
            { id: 'opt-3', text: '行ERCP检查排除胆管结石', isCorrect: false, scoreModifier: -5, feedback: '患者已稳定，无需急诊ERCP' }
          ],
          timeLimit: 60,
          score: 10,
          nextNodes: ['node-6'],
          isEndNode: false
        },
        {
          id: 'node-6',
          description: '患者康复出院，2周后门诊复查，血常规正常，CT提示胰腺坏死区域逐渐机化。',
          narrative: '恭喜通关！患者经过规范的内科保守治疗和ICU监护，病情好转出院。急性胰腺炎的治疗重点在于早期识别重症、及时液体复苏和多学科协作管理。',
          options: [],
          timeLimit: 30,
          score: 5,
          nextNodes: [],
          isEndNode: true
        }
      ]
    },
    heartAttack: {
      id: 'heart-attack',
      title: '急性心肌梗死',
      category: 'cardiovascular',
      difficulty: 'easy',
      description: '患者因胸痛急诊，需在黄金时间窗内做出诊疗决策',
      rootNodeId: 'node-1',
      nodes: [
        {
          id: 'node-1',
          description: '患者男性，58岁，因"持续胸痛2小时"急诊入院。疼痛位于胸骨后压榨样，向左肩颈部放射，伴大汗淋漓。血压150/90mmHg，心率90次/分，双肺未闻及湿啰音。',
          options: [
            { id: 'opt-1', text: '立即做18导联心电图，抽血查心肌酶谱、血常规，建立静脉通道', isCorrect: true, scoreModifier: 10, feedback: '正确！心电图和心肌酶是诊断急性心梗的必要检查' },
            { id: 'opt-2', text: '先给止痛药，然后观察', isCorrect: false, scoreModifier: -10, feedback: '错误！未确诊前不宜使用止痛药' },
            { id: 'opt-3', text: '直接送导管室行冠脉造影', isCorrect: false, scoreModifier: -8, feedback: '不合适，应先完成心电图和实验室检查' }
          ],
          timeLimit: 60,
          score: 10,
          nextNodes: ['node-2'],
          isEndNode: false
        },
        {
          id: 'node-2',
          description: '心电图显示：V1-V4导联ST段弓背向上抬高0.2-0.4mV。心肌酶谱：肌钙蛋白I 2.5ng/mL（正常<0.04），CK-MB 85U/L（正常<25）。',
          options: [
            { id: 'opt-1', text: '诊断急性前壁STEMI，嚼服阿司匹林300mg+氯吡格雷600mg，激活导管室', isCorrect: true, scoreModifier: 15, feedback: '正确！STEMI诊断明确，需双抗治疗并启动再灌注流程' },
            { id: 'opt-2', text: '等待心肌酶结果确认后再治疗', isCorrect: false, scoreModifier: -12, feedback: '错误！STEMI需立即处理，时间就是心肌' },
            { id: 'opt-3', text: '给予低分子肝素抗凝治疗', isCorrect: false, scoreModifier: -5, feedback: '抗凝是治疗的一部分，但需先激活导管室' }
          ],
          timeLimit: 60,
          score: 15,
          nextNodes: ['node-3'],
          isEndNode: false
        },
        {
          id: 'node-3',
          description: '患者在转运途中突然出现意识丧失，心电监护示室颤。',
          options: [
            { id: 'opt-1', text: '立即非同步直流电除颤200J，同时胸外按压', isCorrect: true, scoreModifier: 20, feedback: '正确！室颤需立即电除颤，这是恢复灌注的最快方式' },
            { id: 'opt-2', text: '静脉推注胺碘酮150mg', isCorrect: false, scoreModifier: -10, feedback: '室颤时应立即电除颤，药物不是首选' },
            { id: 'opt-3', text: '继续转运至导管室', isCorrect: false, scoreModifier: -15, feedback: '危险！室颤时必须原地抢救' }
          ],
          timeLimit: 45,
          score: 20,
          nextNodes: ['node-4'],
          isEndNode: false
        },
        {
          id: 'node-4',
          description: '除颤后患者恢复窦性心律，意识转清，血压100/65mmHg，心率95次/分。此时导管室已准备好。',
          options: [
            { id: 'opt-1', text: '直接送入导管室行急诊PCI', isCorrect: true, scoreModifier: 15, feedback: '正确！患者已恢复稳定，应尽快行血运重建' },
            { id: 'opt-2', text: '先收入CCU观察生命体征', isCorrect: false, scoreModifier: -8, feedback: 'STEMI患者除颤恢复后应尽快行PCI' },
            { id: 'opt-3', text: '静脉溶栓治疗', isCorrect: false, scoreModifier: -5, feedback: '有介入条件时优先PCI，溶栓是备选' }
          ],
          timeLimit: 60,
          score: 15,
          nextNodes: ['node-5'],
          isEndNode: false
        },
        {
          id: 'node-5',
          description: '冠脉造影显示：左前降支近段完全闭塞，TIMI血流0级。于LAD近段植入支架1枚，TIMI血流恢复3级。',
          narrative: '手术成功！患者血流恢复，胸痛缓解，生命体征平稳。术后需继续双抗治疗、心电监护、控制危险因素。',
          options: [],
          timeLimit: 30,
          score: 10,
          nextNodes: [],
          isEndNode: true
        }
      ]
    },
    pneumonia: {
      id: 'pneumonia',
      title: '社区获得性肺炎',
      category: 'respiratory',
      difficulty: 'easy',
      description: '患者因发热咳嗽入院，需要评估严重程度并制定抗感染方案',
      rootNodeId: 'node-1',
      nodes: [
        {
          id: 'node-1',
          description: '患者女性，32岁，因"发热、咳嗽、咳痰3天"就诊。体温38.5℃，呼吸平稳，双肺呼吸音粗，右下肺可闻及湿啰音。',
          options: [
            { id: 'opt-1', text: '查血常规、C反应蛋白、胸片，初步评估病情', isCorrect: true, scoreModifier: 10, feedback: '正确！CAP评估需完善实验室和影像检查' },
            { id: 'opt-2', text: '直接使用抗生素治疗', isCorrect: false, scoreModifier: -8, feedback: '不合适，应先完善检查评估病情' },
            { id: 'opt-3', text: '回家休息，多喝水，1周后复诊', isCorrect: false, scoreModifier: -10, feedback: '需警惕肺炎可能，应完善检查' }
          ],
          timeLimit: 60,
          score: 10,
          nextNodes: ['node-2'],
          isEndNode: false
        },
        {
          id: 'node-2',
          description: '血常规：WBC 12×10⁹/L，NE% 85%，CRP 85mg/L。胸片：右肺下叶片状高密度影。',
          options: [
            { id: 'opt-1', text: '诊断右肺肺炎，根据CURB-65评分评估严重程度，制定抗感染方案', isCorrect: true, scoreModifier: 15, feedback: '正确！CAP需使用CURB-65评分指导治疗场所决策' },
            { id: 'opt-2', text: '诊断肺炎，直接门诊输液治疗', isCorrect: false, scoreModifier: -5, feedback: '需先评估严重程度再决定治疗场所' },
            { id: 'opt-3', text: '进一步行CT检查', isCorrect: false, scoreModifier: -3, feedback: '胸片已明确诊断，无需过度检查' }
          ],
          timeLimit: 90,
          score: 15,
          nextNodes: ['node-3'],
          isEndNode: false
        },
        {
          id: 'node-3',
          description: 'CURB-65评分：意识清楚，血压正常，呼吸频率18次/分，血氧饱和度96%，年龄32岁。评分为0分。',
          options: [
            { id: 'opt-1', text: '轻度肺炎，可门诊治疗，口服抗生素+对症支持', isCorrect: true, scoreModifier: 10, feedback: '正确！CURB-65=0分适合门诊治疗' },
            { id: 'opt-2', text: '收住院治疗', isCorrect: false, scoreModifier: -8, feedback: 'CURB-65=0分无需住院，门诊治疗即可' },
            { id: 'opt-3', text: '住ICU', isCorrect: false, scoreModifier: -12, feedback: '不符合ICU收治指征' }
          ],
          timeLimit: 60,
          score: 10,
          nextNodes: ['node-4'],
          isEndNode: false
        },
        {
          id: 'node-4',
          description: '门诊治疗3天后，患者仍有发热，体温38℃，咳嗽咳痰未见明显好转。',
          options: [
            { id: 'opt-1', text: '复查血常规+CRP，评估疗效，必要时调整抗生素', isCorrect: true, scoreModifier: 12, feedback: '正确！疗效不佳需复查评估并调整方案' },
            { id: 'opt-2', text: '继续原方案治疗', isCorrect: false, scoreModifier: -8, feedback: '3天无效需重新评估' },
            { id: 'opt-3', text: '直接升级抗生素', isCorrect: false, scoreModifier: -5, feedback: '应先复查评估再调整' }
          ],
          timeLimit: 60,
          score: 12,
          nextNodes: ['node-5'],
          isEndNode: false
        },
        {
          id: 'node-5',
          description: '复查结果：WBC 11×10⁹/L，CRP 60mg/L，较前下降。体温略有下降趋势。',
          options: [
            { id: 'opt-1', text: '继续当前方案，再观察2-3天，门诊随访', isCorrect: true, scoreModifier: 8, feedback: '正确！炎症指标下降说明治疗有效' },
            { id: 'opt-2', text: '立即更换抗生素', isCorrect: false, scoreModifier: -6, feedback: '指标已有好转，无需急于换药' },
            { id: 'opt-3', text: '住院静脉输液', isCorrect: false, scoreModifier: -5, feedback: '病情好转中，可继续门诊治疗' }
          ],
          timeLimit: 60,
          score: 8,
          nextNodes: ['node-6'],
          isEndNode: false
        },
        {
          id: 'node-6',
          description: '1周后复诊，患者体温正常，咳嗽明显好转，复查胸片提示右下肺炎症明显吸收。',
          narrative: '恭喜通关！患者经过规范的抗感染治疗，肺炎逐渐吸收好转。CAP治疗的成功关键在于：早期诊断、规范评估、正确选择治疗场所和抗感染方案、以及充分的随访。',
          options: [],
          timeLimit: 30,
          score: 5,
          nextNodes: [],
          isEndNode: true
        }
      ]
    }
  };
}

export function saveSampleCases(casesDir: string): void {
  const cases = createSampleCases();

  for (const [name, data] of Object.entries(cases)) {
    const caseData = data as any;
    // Use the case's internal id for the filename
    const filePath = path.join(casesDir, `${caseData.id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }
}