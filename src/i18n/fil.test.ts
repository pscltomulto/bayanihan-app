import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import { en } from './en';
import { fil } from './fil';

type Tree = { [key: string]: string | Tree };

function flatten(node: Tree, path: string[] = []): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[[...path, key].join('.'), value] as [string, string]]
      : flatten(value, [...path, key]),
  );
}

const english = new Map(flatten(en));
const filipino = new Map(flatten(fil));
const pluralSuffix = /_(zero|one|two|few|many|other)$/;

function placeholders(text: string) {
  return [...new Set(text.match(/\{\{\s*[\w.]+\s*\}\}|<\/?[a-z]+\s*\/?>/g) ?? [])].sort();
}

// Names, loanwords Filipino speakers use as they are, and strings made only of numbers and symbols.
const sameInBoth = new Set([
  'common.ok',
  'back.ok',
  'notices.ok',
  'language.en',
  'language.fil',
  'languageSheet.title',
  'phone.label',
  'payout.number',
  'code.label',
  'firstRun.barangay',
  'profile.barangay',
  'me.standing',
  'meHub.standing',
  'verify.types.philsys',
  'verify.types.drivers_license',
  'verify.types.umid',
  'verify.types.postal',
  'verify.types.voters',
  'verify.short.philsys',
  'verify.short.drivers_license',
  'verify.short.umid',
  'verify.short.postal',
  'verify.short.voters',
  'verify.selfie',
  'camera.selfieTitle',
  'legal.terms',
  'legal.privacy',
  'help.terms',
  'help.privacy',
  'help.legal',
  'user.title',
  'meHub.profile',
  'detail.feeFee',
  'confirm.fee',
  'dispute.fee',
  'cashOut.feeShort',
  'history.kind.fee',
  'map.osm',
  'chat.title',
  'wallet.available',
  'rating.star.3',
  'report.reason.spam',
  'payout.channel.gcash',
  'payout.channel.maya',
  'cashIn.gcash',
  'cashIn.maya',
  'payout.default',
  'cashOutStatus.title',
  'cashIn.points',
  'meHub.app',
  'meHub.account',
  'meHub.wallet',
  'meHub.notifications',
  'notices.bell_zero',
  'pushSettings.push',
  'meHub.version',
  'notices.from',
  'shell.nav.browse',
  'shell.nav.wallet',
  'shell.titles.chat',
  'shell.titles.profile',
  'shell.titles.wallet',
  'shell.titles.cashOutStatus',
  'shell.titles.standing',
  'shell.titles.pushSettings',
  'shell.titles.notifications',
  'payout.numberPlaceholder',
]);

describe('the Filipino draft', () => {
  it('has a Filipino string for every English one, and nothing else', () => {
    expect([...filipino.keys()]).toEqual([...english.keys()]);
    for (const [key, text] of english) {
      if (text !== '') expect(filipino.get(key), key).not.toBe('');
    }
  });

  it('keeps every placeholder and tag of the English string', () => {
    for (const [key, text] of english) {
      // Filipino counts more numbers as "one" than English, so a plural form answers to the whole English family.
      const source =
        pluralSuffix.test(key) && !key.endsWith('_zero')
          ? english.get(key.replace(pluralSuffix, '_other'))!
          : text;
      expect(placeholders(filipino.get(key)!), key).toEqual(placeholders(source));
    }
  });

  it('has each plural form Filipino uses, and i18next picks the right one', async () => {
    const categories = new Intl.PluralRules('fil').resolvedOptions().pluralCategories;
    expect([...categories].sort()).toEqual(['one', 'other']);
    const families = new Set(
      [...english.keys()]
        .filter((key) => /_(one|other)$/.test(key))
        .map((key) => key.replace(pluralSuffix, '')),
    );
    for (const family of families) {
      for (const category of categories)
        expect(filipino.has(`${family}_${category}`), `${family}_${category}`).toBe(true);
    }

    const instance = i18next.createInstance();
    await instance.init({
      lng: 'fil',
      resources: { fil: { translation: { n_one: 'one {{count}}', n_other: 'other {{count}}' } } },
    });
    expect(
      [1, 2, 3, 4, 5, 6, 9, 11, 14, 16, 19, 21].map((count) => instance.t('n', { count })),
    ).toEqual([
      'one 1',
      'one 2',
      'one 3',
      'other 4',
      'one 5',
      'other 6',
      'other 9',
      'one 11',
      'other 14',
      'other 16',
      'other 19',
      'one 21',
    ]);
  });

  it('differs from English unless the string is a name, a loanword or only numbers and symbols', () => {
    const same = [...english].filter(([key, text]) => {
      if (filipino.get(key) !== text || sameInBoth.has(key)) return false;
      return /\p{L}/u.test(
        text.replace(/\{\{\s*[\w.]+\s*\}\}/g, '').replace(/\b(pts|km|min)\b/g, ''),
      );
    });
    expect(same.map(([key]) => key)).toEqual([]);
  });
});
