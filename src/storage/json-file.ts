import { mkdirSync, readFileSync, renameSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { t } from "../i18n.js";

const LOCK_STALE_MS = 2000;

/**
 * Ficheiro JSON partilhado entre processos (proxy, dashboard, CLI). Relê do disco
 * quando outro processo o alterou, escreve de forma atómica e, se estiver
 * corrompido, põe-o de lado em vez de impedir o arranque.
 */
export class JsonFile<T> {
  private value: T | undefined;
  private stamp = "";

  constructor(
    private readonly path: string,
    private readonly parse: (raw: unknown) => T,
  ) {}

  private currentStamp(): string {
    const stat = statSync(this.path, { throwIfNoEntry: false });
    return stat ? `${stat.ino}:${stat.mtimeMs}:${stat.size}` : "missing";
  }

  read(): T {
    const stamp = this.currentStamp();
    if (this.value !== undefined && stamp === this.stamp) return this.value;
    let raw: unknown;
    if (stamp !== "missing") {
      const content = readFileSync(this.path, "utf-8");
      try {
        raw = JSON.parse(content);
      } catch {
        const backup = `${this.path}.corrupt-${Date.now()}`;
        renameSync(this.path, backup);
        console.error(`MegaBrain: ${this.path} ${t("was corrupted and was moved to", "estava corrompido e foi guardado em")} ${backup}`);
      }
    }
    this.value = this.parse(raw);
    // Marca de antes da leitura: se alguém escreveu entretanto, a próxima leitura volta ao disco.
    this.stamp = stamp;
    return this.value;
  }

  /** Lê, altera e grava sem perder alterações feitas ao mesmo tempo por outro processo. */
  update(change: (value: T) => T): void {
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    const lock = `${this.path}.lock`;
    this.acquire(lock);
    try {
      this.write(change(this.read()));
    } finally {
      rmdirSync(lock);
    }
  }

  private acquire(lock: string): void {
    for (;;) {
      try {
        mkdirSync(lock); // criar uma pasta é atómico: só um processo consegue
        return;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      }
      const stat = statSync(lock, { throwIfNoEntry: false });
      if (stat && Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
        // Ficou de um processo que morreu a meio.
        try {
          rmdirSync(lock);
        } catch {}
      } else {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2);
      }
    }
  }

  private write(value: T): void {
    const temp = `${this.path}.${process.pid}.tmp`;
    // Só o dono lê: a cache contém prompts e respostas.
    writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
    renameSync(temp, this.path);
    this.value = value;
    this.stamp = this.currentStamp();
  }
}
