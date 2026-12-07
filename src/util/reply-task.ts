import type {StoredMessage} from '~/message-format';
import type {ReplyMessageItem} from './reply-tool';

/** 上一轮实际发送的信息，供下一轮回复引用与兜底定位 */
export interface TurnLocation {
    messageId?: number;
    time?: number;
    messages: ReplyMessageItem[];
}

export interface ReplyTask {
    type: 'at' | 'silence' | 'scheduled' | 'research';
    triggerDbId: number;
    triggerMessageId: number;
    triggerMessage: StoredMessage;
    lastTriggerId: number;
    scheduledTaskName?: string;
    /** 仅 type === 'research'：本次深度研究是否成功（用于失败兜底文案） */
    researchSuccess?: boolean;
    /** 仅 type === 'research'：当前已累计的深度研究轮数（用于限制链式深度研究次数） */
    researchRound?: number;
    /** 仅 type === 'research'：发起研究的上一轮回复位置，用于默认引用与失败兜底 */
    prevTurn?: TurnLocation;
}

export interface ScheduledReplyTask {
    name: string;
    prompt: string;
    deepResearchTopic?: string;
}
