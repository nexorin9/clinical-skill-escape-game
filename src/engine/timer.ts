import { EventEmitter } from 'events';

export enum TimerState {
  STOPPED = 'STOPPED',
  RUNNING = 'RUNNING',
  PAUSED = 'PAUSED'
}

export interface TimerConfig {
  timeLimit: number; // seconds
  onTick?: (remaining: number) => void;
  onTimeUp?: () => void;
}

export class GameTimer extends EventEmitter {
  private state: TimerState = TimerState.STOPPED;
  private timeLimit: number;
  private remainingTime: number = 0;
  private intervalId: NodeJS.Timeout | null = null;
  private onTimeUpCallback?: () => void;
  private onTickCallback?: (remaining: number) => void;

  constructor(config: TimerConfig) {
    super();
    this.timeLimit = config.timeLimit;
    this.onTimeUpCallback = config.onTimeUp;
    this.onTickCallback = config.onTick;
  }

  start(): void {
    if (this.state === TimerState.RUNNING) return;

    this.remainingTime = this.timeLimit;
    this.state = TimerState.RUNNING;

    this.intervalId = setInterval(() => {
      this.tick();
    }, 1000);
  }

  pause(): void {
    if (this.state !== TimerState.RUNNING) return;

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.state = TimerState.PAUSED;
  }

  resume(): void {
    if (this.state !== TimerState.PAUSED) return;

    this.state = TimerState.RUNNING;
    this.intervalId = setInterval(() => {
      this.tick();
    }, 1000);
  }

  reset(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.remainingTime = 0;
    this.state = TimerState.STOPPED;
  }

  onTimeUp(callback: () => void): void {
    this.onTimeUpCallback = callback;
  }

  onTick(callback: (remaining: number) => void): void {
    this.onTickCallback = callback;
  }

  getRemainingTime(): number {
    return this.remainingTime;
  }

  getState(): TimerState {
    return this.state;
  }

  private tick(): void {
    this.remainingTime--;
    this.emit('tick', this.remainingTime);

    if (this.onTickCallback) {
      this.onTickCallback(this.remainingTime);
    }

    if (this.remainingTime <= 0) {
      this.timeUp();
    }
  }

  private timeUp(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.state = TimerState.STOPPED;
    this.emit('timeUp');

    if (this.onTimeUpCallback) {
      this.onTimeUpCallback();
    }
  }
}