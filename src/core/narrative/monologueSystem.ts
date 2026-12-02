export type MonologueTriggerId =
  | 'TRIGGER_SPAWN'
  | 'TRIGGER_GATE_BLOCKED'
  | 'TRIGGER_SWORD_PICKUP'
  | 'TRIGGER_FIRST_ZOMBIE'
  | 'TRIGGER_MINIBOSS_SIGHT'
  | 'TRIGGER_VILLAGE_ENTER';

export type NarrativeCharacterId = 'leva_junior_monk' | 'wanderer';

export interface MonologueEntry {
  triggerId: MonologueTriggerId;
  speakerName: string;
  speakerTitle: string;
  text: string;
  durationSec: number;
  repeatable?: boolean;
}

/**
 * Modular Character Monologue Dictionary keyed by characterId.
 * Allows adding new playable characters later without touching level scripts.
 */
export const CHARACTER_MONOLOGUES: Record<
  NarrativeCharacterId,
  Record<MonologueTriggerId, MonologueEntry>
> = {
  leva_junior_monk: {
    TRIGGER_SPAWN: {
      triggerId: 'TRIGGER_SPAWN',
      speakerName: 'Лёва Младший',
      speakerTitle: 'Монах',
      text: '«Э-э-э... А где потолок? Вчера вроде дома засыпал, а тут лес какой-то и дырка в воздухе шипит... ЭЙ! КТО-НИБУДЬ! МАМ, Я В ЛЕСУ! ...Хм, не отвечает. Ну ладно, пойду погуляю.»',
      durationSec: 7.5,
    },
    TRIGGER_GATE_BLOCKED: {
      triggerId: 'TRIGGER_GATE_BLOCKED',
      speakerName: 'Лёва Младший',
      speakerTitle: 'Монах',
      text: '«О, там за кустами кто-то хрипит! Надо пойти спросить дорогу... Стоп, а если он кусается? У меня даже палки нет! Вон у дядьки у выхода меч валяется — сначала возьму, а то неудобно с пустыми руками в гости идти.»',
      durationSec: 7.0,
      repeatable: true,
    },
    TRIGGER_SWORD_PICKUP: {
      triggerId: 'TRIGGER_SWORD_PICKUP',
      speakerName: 'Лёва Младший',
      speakerTitle: 'Монах',
      text: '«Ух ты, настоящий меч! Тяжёлый, правда, и ржавый весь... АААА! СМОТРИТЕ, Я РЫЦАРЬ! ...Ой, чего это я разорался, темно же. Всё-всё, тихо иду.»',
      durationSec: 6.5,
    },
    TRIGGER_FIRST_ZOMBIE: {
      triggerId: 'TRIGGER_FIRST_ZOMBIE',
      speakerName: 'Лёва Младший',
      speakerTitle: 'Монах',
      text: '«Здорово, мужик! Ты чего такой зелёный, заболел? ЭЙ, БРАТАН, ТЫ ЧЕГО РЫЧИШЬ?! Я ЖЕ ПОЗДОРОВАТЬСЯ ПОДОШЁЛ! Ну всё, сам напросился, сейчас буду мечом махать!»',
      durationSec: 6.8,
    },
    TRIGGER_MINIBOSS_SIGHT: {
      triggerId: 'TRIGGER_MINIBOSS_SIGHT',
      speakerName: 'Лёва Младший',
      speakerTitle: 'Монах',
      text: '«Ого, какой здоровый дядя... И бревно у него знатное. ЭЙ, БОЛЬШОЙ! ЗАЧЕМ ЗАБОР ЛОМАЕШЬ, ДВЕРЬ ЖЕ РЯДОМ?! ААААА! НА ПОЛУЧАЙ!»',
      durationSec: 6.5,
    },
    TRIGGER_VILLAGE_ENTER: {
      triggerId: 'TRIGGER_VILLAGE_ENTER',
      speakerName: 'Лёва Младший',
      speakerTitle: 'Монах',
      text: '«Фух, еле отмахался! О, камушек светится, тёпленький... УРА-А-А! Я В ДЕРЕВНЮ ПРИШЁЛ! ЛЮДИ, ВЫ ГДЕ?! ...Ой, опять заорал.»',
      durationSec: 6.8,
    },
  },
  wanderer: {
    TRIGGER_SPAWN: {
      triggerId: 'TRIGGER_SPAWN',
      speakerName: 'Безымянный Попаданец',
      speakerTitle: 'Странник',
      text: '«Шов Разлома ещё дымится... Лес чужой, небо мёртвое. Надо осмотреться и найти оружие.»',
      durationSec: 5.5,
    },
    TRIGGER_GATE_BLOCKED: {
      triggerId: 'TRIGGER_GATE_BLOCKED',
      speakerName: 'Безымянный Попаданец',
      speakerTitle: 'Странник',
      text: '«В темноте на тропе кто-то бродит. С пустыми руками туда идти глупо — у павшего солдата лежит клинок.»',
      durationSec: 5.5,
      repeatable: true,
    },
    TRIGGER_SWORD_PICKUP: {
      triggerId: 'TRIGGER_SWORD_PICKUP',
      speakerName: 'Безымянный Попаданец',
      speakerTitle: 'Странник',
      text: '«Старый солдатский клинок, зазубренный, но удар выдержит. Путь открыт.»',
      durationSec: 5.0,
    },
    TRIGGER_FIRST_ZOMBIE: {
      triggerId: 'TRIGGER_FIRST_ZOMBIE',
      speakerName: 'Безымянный Попаданец',
      speakerTitle: 'Странник',
      text: '«Ходячий мертвец со следами Разлома. Проверим сталь в деле.»',
      durationSec: 5.0,
    },
    TRIGGER_MINIBOSS_SIGHT: {
      triggerId: 'TRIGGER_MINIBOSS_SIGHT',
      speakerName: 'Безымянный Попаданец',
      speakerTitle: 'Странник',
      text: '«Огромный таран у ворот деревни. Придётся свалить его, иначе внутрь не попасть.»',
      durationSec: 5.5,
    },
    TRIGGER_VILLAGE_ENTER: {
      triggerId: 'TRIGGER_VILLAGE_ENTER',
      speakerName: 'Безымянный Попаданец',
      speakerTitle: 'Странник',
      text: '«Обелиск откликнулся. За частоколом тихо, но огни горят — значит, выжившие здесь.»',
      durationSec: 5.5,
    },
  },
};

export interface ActiveSubtitleState {
  characterId: NarrativeCharacterId;
  entry: MonologueEntry;
  remainingSec: number;
}

export class MonologueController {
  private readonly firedOnce = new Set<MonologueTriggerId>();
  private active: ActiveSubtitleState | null = null;
  private gateRepeatCooldownSec = 0;

  public mapAppearanceToCharacterId(appearanceId: 'wanderer' | 'leva_junior'): NarrativeCharacterId {
    return appearanceId === 'leva_junior' ? 'leva_junior_monk' : 'wanderer';
  }

  public trigger(
    triggerId: MonologueTriggerId,
    characterId: NarrativeCharacterId
  ): MonologueEntry | null {
    const dict = CHARACTER_MONOLOGUES[characterId];
    const entry = dict?.[triggerId];
    if (!entry) return null;

    if (!entry.repeatable) {
      if (this.firedOnce.has(triggerId)) return null;
      this.firedOnce.add(triggerId);
    } else {
      if (this.gateRepeatCooldownSec > 0) return null;
      this.gateRepeatCooldownSec = 6.5;
    }

    this.active = {
      characterId,
      entry,
      remainingSec: entry.durationSec,
    };
    return entry;
  }

  public step(dt: number): void {
    if (this.gateRepeatCooldownSec > 0) {
      this.gateRepeatCooldownSec = Math.max(0, this.gateRepeatCooldownSec - dt);
    }
    if (this.active) {
      this.active.remainingSec -= dt;
      if (this.active.remainingSec <= 0) {
        this.active = null;
      }
    }
  }

  public dismiss(): void {
    this.active = null;
  }

  public getActive(): ActiveSubtitleState | null {
    return this.active;
  }

  public hasTriggered(triggerId: MonologueTriggerId): boolean {
    return this.firedOnce.has(triggerId);
  }

  public getTriggeredList(): MonologueTriggerId[] {
    return Array.from(this.firedOnce);
  }

  public restoreTriggeredList(ids: readonly string[]): void {
    this.firedOnce.clear();
    for (const id of ids) {
      this.firedOnce.add(id as MonologueTriggerId);
    }
  }

  public reset(): void {
    this.firedOnce.clear();
    this.active = null;
    this.gateRepeatCooldownSec = 0;
  }
}
