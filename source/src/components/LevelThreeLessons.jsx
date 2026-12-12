import { useEffect, useMemo, useState } from 'react'
import { cheer, playClip } from '../audio/engine.js'
import { levelThreeIntro, levelThreeLessons } from '../data/level3Lessons.js'
import BackHeader from './BackHeader.jsx'
import Card from './Card.jsx'
import { heading, primaryButton, secondaryButton } from '../ui/tokens.js'

const STORAGE_KEY = 'fd-level3-progress-v1'

const colors = {
  ink: '#1a3a5c',
  blue: '#3a90c8',
  pale: '#aac5db',
  green: '#2e9e6e',
  purple: '#8e44ad',
  orange: '#e67e22',
  red: '#e63946',
  card: 'rgba(255,255,255,.9)',
}

const cardStyle = {
  background: colors.card,
  border: '1.5px solid rgba(184,221,245,.8)',
  borderRadius: 22,
  boxShadow: '0 4px 18px rgba(100,160,230,.14)',
}

const initialProgress = () => ({
  completed: [],
  stars: {},
  mastery: {},
  correct: 0,
  attempts: 0,
})

const normalize = (text = '') => text
  .replace(/[\u064B-\u065F\u0670]/g, '')
  .replace(/[\u0622\u0623\u0625]/g, 'ا')
  .replace(/[\u064A]/g, 'ی')
  .replace(/[\u0643]/g, 'ک')
  .replace(/[\u200c\u200e\u200f\s.,!?؛؟]/g, '')

const hasPersian = (text = '') => /[\u0600-\u06ff]/.test(text)

const shuffled = (items) => {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[other]] = [copy[other], copy[index]]
  }
  return copy
}

function useLevelThreeProgress() {
  const [progress, setProgress] = useState(() => {
    if (typeof window === 'undefined') return initialProgress()
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY))
      if (!saved || typeof saved !== 'object') return initialProgress()
      return {
        ...initialProgress(),
        ...saved,
        completed: Array.isArray(saved.completed) ? saved.completed : [],
        stars: saved.stars || {},
        mastery: saved.mastery || {},
      }
    } catch {
      return initialProgress()
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress))
    } catch {
      // Progress is optional when browser storage is unavailable.
    }
  }, [progress])

  return [progress, setProgress]
}

function usePersianVoiceAvailable() {
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    if (!('speechSynthesis' in window)) return undefined
    const check = () => {
      const voices = window.speechSynthesis.getVoices()
      setAvailable(voices.some((voice) => /^fa([_-]|$)/i.test(voice.lang)))
    }
    check()
    window.speechSynthesis.addEventListener?.('voiceschanged', check)
    const timeout = window.setTimeout(check, 350)
    return () => {
      window.clearTimeout(timeout)
      window.speechSynthesis.removeEventListener?.('voiceschanged', check)
    }
  }, [])

  return available
}

function speak(sentence, voiceAvailable) {
  if (sentence.audio) {
    playClip(sentence.audio)
    return
  }
  if (!voiceAvailable || !('speechSynthesis' in window)) return
  const voices = window.speechSynthesis.getVoices()
  const voice = voices.find((item) => /^fa([_-]|$)/i.test(item.lang))
  if (!voice) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(sentence.persian)
  utterance.lang = 'fa-IR'
  utterance.voice = voice
  utterance.rate = 0.78
  window.speechSynthesis.speak(utterance)
}

function SentenceSoundButton({ sentence, compact = false }) {
  const voiceAvailable = usePersianVoiceAvailable()
  const canPlay = Boolean(sentence.audio) || voiceAvailable
  const fallback = !sentence.audio
  return (
    <button
      className="bb"
      disabled={!canPlay}
      onClick={() => speak(sentence, voiceAvailable)}
      aria-label={`Listen to ${sentence.persian}`}
      title={canPlay ? (fallback ? 'Temporary device Persian voice' : 'Listen to the recorded sentence') : 'A Persian device voice is not available'}
      style={{
        ...secondaryButton,
        padding: compact ? '7px 11px' : '8px 15px',
        fontSize: compact ? '.76rem' : '.84rem',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        opacity: canPlay ? 1 : 0.55,
        cursor: canPlay ? 'pointer' : 'not-allowed',
      }}
    >
      {canPlay ? (fallback ? '🔊 Device voice' : '🔊 Listen') : '🔇 Voice unavailable'}
    </button>
  )
}

function ColoredVerb({ verb }) {
  if (!verb?.full) return null
  const pieces = []
  if (verb.prefix) pieces.push(<span key="prefix" style={{ color: colors.blue }}>{verb.prefix}</span>)
  if (verb.stem) pieces.push(<span key="stem" style={{ color: colors.blue }}>{verb.stem}</span>)
  if (verb.ending) pieces.push(<span key="ending" style={{ color: colors.orange }}>{verb.ending}</span>)
  return <span style={{ whiteSpace: 'nowrap' }}>{pieces.length ? pieces : verb.full}</span>
}

function ColoredSentence({ sentence, size = '2.15rem' }) {
  const text = sentence.persian
  const pronoun = sentence.pronoun
  const verb = sentence.verb
  const verbStart = verb?.full ? text.lastIndexOf(verb.full) : -1
  const pronounLength = pronoun && text.startsWith(pronoun) ? pronoun.length : 0
  const beforeVerb = verbStart >= 0 ? text.slice(pronounLength, verbStart) : text.slice(pronounLength)
  const afterVerb = verbStart >= 0 ? text.slice(verbStart + verb.full.length) : ''

  return (
    <div
      lang="fa"
      dir="rtl"
      style={{
        fontFamily: "'Vazirmatn',serif",
        color: colors.ink,
        fontWeight: 900,
        fontSize: size,
        lineHeight: 1.55,
        textAlign: 'center',
      }}
    >
      {pronounLength > 0 && <span style={{ color: colors.purple }}>{pronoun}</span>}
      {beforeVerb}
      {verbStart >= 0 ? <ColoredVerb verb={verb} /> : ''}
      {afterVerb}
    </div>
  )
}

function SentenceCard({ sentence, showLegend = false }) {
  return (
    <Card style={{ ...cardStyle, padding: '20px 18px', textAlign: 'center', marginBottom: 14 }}>
      {sentence.emoji && <div aria-hidden="true" style={{ fontSize: '2.25rem', marginBottom: 5 }}>{sentence.emoji}</div>}
      <ColoredSentence sentence={sentence} />
      <div dir="ltr" style={{ color: colors.purple, fontSize: '.93rem', fontStyle: 'italic', marginTop: 4 }}>
        {sentence.pronunciation}
      </div>
      <div dir="ltr" style={{ color: '#52708c', fontSize: '.9rem', fontWeight: 700, marginTop: 3 }}>
        {sentence.english}
      </div>
      <div style={{ marginTop: 11 }}><SentenceSoundButton sentence={sentence} /></div>
      {showLegend && sentence.verb && (
        <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8, marginTop: 12, fontSize: '.72rem', fontWeight: 800 }}>
          <span style={{ color: colors.purple }}>■ subject</span>
          <span style={{ color: colors.blue }}>■ verb stem</span>
          <span style={{ color: colors.orange }}>■ ending</span>
        </div>
      )}
    </Card>
  )
}

function ProgressDots({ step, count = 5 }) {
  return (
    <div aria-label={`Step ${step + 1} of ${count}`} style={{ display: 'flex', justifyContent: 'center', gap: 7, marginBottom: 16 }}>
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          style={{
            width: 10,
            height: 10,
            borderRadius: 20,
            background: index <= step ? colors.purple : '#d7e6f2',
            transition: 'background .2s',
          }}
        />
      ))}
    </div>
  )
}

function ChoiceActivity({ activity, onComplete, label = 'Choose the correct answer' }) {
  const [selected, setSelected] = useState(null)
  const choices = useMemo(() => shuffled(activity.choices || []), [activity])
  const correct = selected === activity.answer

  const choose = (choice) => {
    if (correct) return
    setSelected(choice)
    if (choice === activity.answer) cheer()
  }

  return (
    <Card style={{ ...cardStyle, padding: 20, textAlign: 'center' }}>
      <div style={{ color: colors.purple, fontSize: '.76rem', textTransform: 'uppercase', letterSpacing: 1.2, fontWeight: 900, marginBottom: 7 }}>{label}</div>
      {activity.emoji && <div aria-hidden="true" style={{ fontSize: '2.7rem', marginBottom: 8 }}>{activity.emoji}</div>}
      {activity.listenSentence && <div style={{ marginBottom: 10 }}><SentenceSoundButton sentence={activity.listenSentence} /></div>}
      {activity.promptPersian && (
        <div lang="fa" dir="rtl" style={{ fontFamily: "'Vazirmatn',serif", color: colors.ink, fontSize: '2rem', fontWeight: 900, marginBottom: 9 }}>
          {activity.promptPersian}
        </div>
      )}
      <div style={{ color: colors.blue, fontWeight: 900, lineHeight: 1.45, marginBottom: 13 }}>{activity.prompt}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(105px,1fr))', gap: 9 }}>
        {choices.map((choice, index) => {
          const isSelected = selected === choice
          return (
            <button
              key={`${choice}-${index}`}
              className="bb"
              onClick={() => choose(choice)}
              style={{
                ...secondaryButton,
                padding: '12px 8px',
                fontFamily: hasPersian(choice) ? "'Vazirmatn',serif" : undefined,
                fontSize: hasPersian(choice) ? '1.25rem' : '1rem',
                borderColor: isSelected ? (correct ? colors.green : colors.red) : '#b8ddf5',
                background: isSelected ? (correct ? '#e4f7eb' : '#fff0f0') : 'white',
              }}
            >
              {choice}
            </button>
          )
        })}
      </div>
      {selected && (
        <div style={{ marginTop: 12, color: correct ? colors.green : colors.red, fontWeight: 900 }}>
          {correct ? 'آفرین! عالی بود! 🌟' : 'دوباره امتحان کن! ❤️'}
        </div>
      )}
      {correct && (
        <button className="bb" onClick={onComplete} style={{ ...primaryButton, marginTop: 13 }}>
          Continue →
        </button>
      )}
    </Card>
  )
}

function SentenceAssembly({ activity, onComplete }) {
  const [selected, setSelected] = useState([])
  const [checked, setChecked] = useState(false)
  const voiceAvailable = usePersianVoiceAvailable()
  const built = selected.map((index) => activity.tiles[index]).join(' ')
  const correct = normalize(built) === normalize(activity.answer)

  const pick = (index) => {
    setChecked(false)
    setSelected((current) => current.includes(index) ? current : [...current, index])
  }

  const remove = (position) => {
    setChecked(false)
    setSelected((current) => current.filter((_, index) => index !== position))
  }

  const check = () => {
    setChecked(true)
    if (correct) {
      cheer()
      speak({ persian: activity.answer, audio: activity.audio || null }, voiceAvailable)
    }
  }

  return (
    <Card style={{ ...cardStyle, padding: 19, textAlign: 'center' }}>
      <div style={{ color: colors.purple, fontSize: '.76rem', textTransform: 'uppercase', letterSpacing: 1.2, fontWeight: 900, marginBottom: 7 }}>Sentence Assembly</div>
      {activity.emoji && <div aria-hidden="true" style={{ fontSize: '2.6rem', marginBottom: 6 }}>{activity.emoji}</div>}
      <div style={{ color: colors.blue, fontWeight: 900, lineHeight: 1.45, marginBottom: 11 }}>{activity.prompt}</div>
      <div
        dir="rtl"
        lang="fa"
        aria-live="polite"
        style={{ minHeight: 64, padding: '9px 12px', borderRadius: 16, background: '#f3f9fe', fontFamily: "'Vazirmatn',serif", color: colors.ink, fontSize: '1.65rem', marginBottom: 11, lineHeight: 1.65 }}
      >
        {selected.length === 0 ? <span style={{ color: colors.pale }}>روی کارت‌ها بزن</span> : selected.map((tileIndex, index) => (
          <button
            key={`${tileIndex}-${index}`}
            onClick={() => remove(index)}
            title="Remove this word"
            style={{ border: 'none', color: colors.ink, background: 'rgba(142,68,173,.12)', borderRadius: 8, margin: '2px 3px', padding: '2px 7px', fontFamily: "'Vazirmatn',serif", fontSize: '1.4rem', cursor: 'pointer' }}
          >
            {activity.tiles[tileIndex]}
          </button>
        ))}
      </div>
      <div dir="rtl" style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
        {activity.tiles.map((tile, index) => (
          <button
            key={`${tile}-${index}`}
            className="bb"
            disabled={selected.includes(index)}
            onClick={() => pick(index)}
            style={{ ...secondaryButton, padding: '9px 13px', fontFamily: "'Vazirmatn',serif", fontSize: '1.15rem', opacity: selected.includes(index) ? 0.35 : 1 }}
          >
            {tile}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 13 }}>
        <button className="bb" onClick={() => { setSelected([]); setChecked(false) }} style={{ ...secondaryButton, padding: '8px 14px', fontSize: '.82rem' }}>Clear ↺</button>
        <button className="bb" onClick={check} disabled={selected.length !== activity.tiles.length} style={{ ...primaryButton, padding: '8px 14px', fontSize: '.82rem', opacity: selected.length === activity.tiles.length ? 1 : 0.5 }}>Check</button>
      </div>
      {checked && <div style={{ marginTop: 9, color: correct ? colors.green : colors.red, fontWeight: 900 }}>{correct ? 'آفرین! جمله درست است. 🌟' : 'ترتیب را دوباره امتحان کن.'}</div>}
      {checked && correct && <button className="bb" onClick={onComplete} style={{ ...primaryButton, marginTop: 11 }}>Continue →</button>}
    </Card>
  )
}

function VerbFactory({ game, onComplete }) {
  const [selected, setSelected] = useState(null)
  const correct = selected === game.correct
  const endings = useMemo(() => shuffled(game.endings || []), [game])

  const choose = (ending) => {
    if (correct) return
    setSelected(ending)
    if (ending === game.correct) cheer()
  }

  const combined = selected == null ? game.stem : `${game.stem}${selected === '—' ? '' : selected}`
  return (
    <Card style={{ ...cardStyle, padding: 20, textAlign: 'center' }}>
      <div style={{ fontSize: '2.25rem' }}>🏭</div>
      <div style={{ color: colors.purple, fontWeight: 900, margin: '5px 0' }}>Verb Factory · کارخانه فعل</div>
      <div style={{ color: '#52708c', fontSize: '.86rem', marginBottom: 12 }}>Choose the ending that matches the subject.</div>
      <div lang="fa" dir="rtl" style={{ fontFamily: "'Vazirmatn',serif", fontSize: '1.85rem', color: colors.purple, fontWeight: 900 }}>{game.pronoun}</div>
      <div style={{ margin: '8px 0 11px', fontFamily: "'Vazirmatn',serif", fontSize: '2.15rem', fontWeight: 900 }}>
        <span style={{ color: colors.blue }}>{game.stem}</span><span style={{ color: selected == null ? colors.pale : colors.orange }}>{selected == null || selected === '—' ? '' : selected}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
        {endings.map((ending, index) => (
          <button
            key={`${ending}-${index}`}
            className="bb"
            onClick={() => choose(ending)}
            style={{ ...secondaryButton, minWidth: 53, padding: '10px 12px', fontFamily: "'Vazirmatn',serif", fontSize: '1.35rem', borderColor: selected === ending ? (correct ? colors.green : colors.red) : '#b8ddf5' }}
          >
            {ending}
          </button>
        ))}
      </div>
      {selected != null && <div lang="fa" dir="rtl" style={{ marginTop: 13, fontFamily: "'Vazirmatn',serif", color: correct ? colors.green : colors.red, fontSize: '1.1rem', fontWeight: 900 }}>{correct ? `${combined} — آفرین!` : 'دوباره امتحان کن!'}</div>}
      {correct && game.sentence && <div style={{ marginTop: 10 }}><SentenceCard sentence={game.sentence} /></div>}
      {correct && <button className="bb" onClick={onComplete} style={{ ...primaryButton, marginTop: 2 }}>Continue →</button>}
    </Card>
  )
}

function TimeMachine({ game, onComplete }) {
  const [selected, setSelected] = useState(null)
  const correct = selected === game.answer
  const choices = useMemo(() => shuffled(game.times || []), [game])

  const choose = (time) => {
    if (correct) return
    setSelected(time.id)
    if (time.id === game.answer) cheer()
  }

  const chosen = (game.times || []).find((time) => time.id === selected)
  return (
    <Card style={{ ...cardStyle, padding: 20, textAlign: 'center' }}>
      <div style={{ fontSize: '2.5rem' }}>⏳</div>
      <div style={{ color: colors.purple, fontWeight: 900, margin: '5px 0' }}>Time Machine · ماشین زمان</div>
      <div style={{ color: colors.blue, fontWeight: 900, marginBottom: 12 }}>{game.prompt}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 7 }}>
        {choices.map((time) => (
          <button key={time.id} className="bb" onClick={() => choose(time)} style={{ ...secondaryButton, padding: '10px 5px', borderColor: selected === time.id ? (correct ? colors.green : colors.red) : time.color, borderWidth: 2 }}>
            <span style={{ display: 'block', fontWeight: 900, color: time.color }}>{time.label}</span>
            <span lang="fa" dir="rtl" style={{ display: 'block', fontFamily: "'Vazirmatn',serif", fontSize: '1.05rem', color: colors.ink }}>{time.fa}</span>
          </button>
        ))}
      </div>
      {chosen && <div style={{ marginTop: 14 }}><SentenceCard sentence={chosen.sentence} /></div>}
      {selected && <div style={{ color: correct ? colors.green : colors.red, fontWeight: 900, marginTop: 8 }}>{correct ? 'آفرین! زمان درست است. 🌟' : 'به نشانهٔ زمان نگاه کن و دوباره امتحان کن.'}</div>}
      {correct && <button className="bb" onClick={onComplete} style={{ ...primaryButton, marginTop: 12 }}>Continue →</button>}
    </Card>
  )
}

function Conversation({ game, onComplete }) {
  const [answer, setAnswer] = useState(null)
  const correct = answer === game.answer
  const choices = useMemo(() => shuffled(game.choices || []), [game])
  return (
    <Card style={{ ...cardStyle, padding: 20, textAlign: 'center' }}>
      <div style={{ fontSize: '2.4rem' }}>💬</div>
      <div style={{ color: colors.purple, fontWeight: 900, marginBottom: 10 }}>Mini Conversation · گفت‌وگو</div>
      {(game.lines || []).map((line, index) => (
        <div key={index} style={{ background: index % 2 ? '#eef8ff' : '#faf2ff', borderRadius: 14, padding: '9px 12px', marginBottom: 7 }}>
          <ColoredSentence sentence={line} size="1.28rem" />
          <div dir="ltr" style={{ color: '#52708c', fontSize: '.78rem' }}>{line.english}</div>
          <div style={{ marginTop: 5 }}><SentenceSoundButton sentence={line} compact /></div>
        </div>
      ))}
      <div style={{ color: colors.blue, fontWeight: 900, margin: '13px 0 8px' }}>{game.prompt}</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {choices.map((choice, index) => (
          <button key={`${choice}-${index}`} className="bb" onClick={() => { if (!correct) { setAnswer(choice); if (choice === game.answer) cheer() } }} style={{ ...secondaryButton, fontFamily: hasPersian(choice) ? "'Vazirmatn',serif" : undefined, borderColor: answer === choice ? (correct ? colors.green : colors.red) : '#b8ddf5' }}>{choice}</button>
        ))}
      </div>
      {answer && <div style={{ marginTop: 10, color: correct ? colors.green : colors.red, fontWeight: 900 }}>{correct ? 'عالی بود! 🌟' : 'دوباره امتحان کن!'}</div>}
      {correct && <button className="bb" onClick={onComplete} style={{ ...primaryButton, marginTop: 12 }}>Continue →</button>}
    </Card>
  )
}

function ExtraGame({ game, onComplete }) {
  if (!game) return <ChoiceActivity activity={{ prompt: 'Which sentence is correct?', choices: ['من غذا خوردم.', 'من غذا خوردی.', 'من غذا خوردند.'], answer: 'من غذا خوردم.' }} onComplete={onComplete} />
  if (game.type === 'verb-factory') return <VerbFactory game={game} onComplete={onComplete} />
  if (game.type === 'time-machine') return <TimeMachine game={game} onComplete={onComplete} />
  if (game.type === 'conversation') return <Conversation game={game} onComplete={onComplete} />
  if (game.type === 'look-make' || Array.isArray(game.tiles)) return <SentenceAssembly activity={game} onComplete={onComplete} />
  const label = game.type === 'negative' ? 'Make It Negative · جملهٔ منفی' : game.type === 'who-did-it' ? 'Who Did It? · چه کسی؟' : game.type === 'listen-match' ? 'Listen and Match · گوش کن و وصل کن' : 'Extra practice'
  return <ChoiceActivity activity={game} onComplete={onComplete} label={label} />
}

function ConjugationCard({ conjugation }) {
  if (!conjugation?.forms?.length) return null
  return (
    <Card style={{ ...cardStyle, padding: 18, marginBottom: 15 }}>
      <div style={{ textAlign: 'center', color: colors.purple, fontWeight: 900, marginBottom: 4 }}>{conjugation.label}</div>
      <div style={{ textAlign: 'center', color: '#52708c', fontSize: '.84rem', marginBottom: 12 }}>
        <span lang="fa" dir="rtl" style={{ fontFamily: "'Vazirmatn',serif", fontWeight: 800 }}>{conjugation.infinitive}</span> · {conjugation.pronunciation} · {conjugation.english}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(135px,1fr))', gap: 8 }}>
        {conjugation.forms.map((form, index) => (
          <div key={`${form.pronoun}-${index}`} style={{ background: '#f8fcff', border: '1px solid #d8eaf6', borderRadius: 14, padding: '9px 8px', textAlign: 'center' }}>
            <div lang="fa" dir="rtl" style={{ fontFamily: "'Vazirmatn',serif", fontSize: '1.05rem', fontWeight: 900 }}>
              <span style={{ color: colors.purple }}>{form.pronoun}</span>{' '}
              <span style={{ whiteSpace: 'nowrap' }}><span style={{ color: colors.blue }}>{form.prefix || ''}{form.stem || ''}</span><span style={{ color: colors.orange }}>{form.ending === '—' ? '' : form.ending || ''}</span></span>
            </div>
            {form.persian && <div lang="fa" dir="rtl" style={{ fontFamily: "'Vazirmatn',serif", fontSize: '.92rem', color: colors.ink, marginTop: 4 }}>{form.persian}</div>}
            <div dir="ltr" style={{ color: colors.purple, fontStyle: 'italic', fontSize: '.72rem', marginTop: 4 }}>{form.pronunciation}</div>
            <div dir="ltr" style={{ color: '#52708c', fontSize: '.7rem', marginTop: 2 }}>{form.english}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 9, flexWrap: 'wrap', marginTop: 11, fontSize: '.72rem', fontWeight: 800 }}>
        <span style={{ color: colors.purple }}>■ subject</span><span style={{ color: colors.blue }}>■ stem</span><span style={{ color: colors.orange }}>■ ending</span>
      </div>
    </Card>
  )
}

function Timeline({ items }) {
  if (!items?.length) return null
  return (
    <Card style={{ ...cardStyle, padding: 16, marginBottom: 15 }}>
      <div style={{ textAlign: 'center', color: colors.purple, fontWeight: 900, marginBottom: 10 }}>🗓️ Time words help us tell the story</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 7 }}>
        {items.map((item) => (
          <div key={item.id} style={{ borderTop: `5px solid ${item.color}`, background: '#f9fcff', borderRadius: 13, padding: '8px 5px', textAlign: 'center' }}>
            <div style={{ fontSize: '.72rem', fontWeight: 900, color: item.color }}>{item.label}</div>
            <div lang="fa" dir="rtl" style={{ fontFamily: "'Vazirmatn',serif", color: colors.ink, fontWeight: 900, marginTop: 2 }}>{item.fa}</div>
            <div dir="ltr" style={{ color: colors.purple, fontSize: '.68rem', fontStyle: 'italic' }}>{item.pronunciation}</div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function LessonJourney({ lesson, onBack, onFinish, onMastery }) {
  const [step, setStep] = useState(0)
  const stepTitles = ['Learn', 'Choose', 'Build', 'Play', 'Review']
  const next = () => setStep((current) => Math.min(current + 1, stepTitles.length - 1))
  const advance = () => {
    onMastery()
    next()
  }

  return (
    <div style={{ padding: '16px 16px 70px' }}>
      <BackHeader onBack={onBack} label="← Back to Level 3" />
      <div style={{ textAlign: 'center', marginBottom: 13 }}>
        <div style={{ fontSize: '2.4rem' }}>{lesson.emoji}</div>
        <h2 style={{ ...heading, color: colors.purple, fontSize: '1.5rem', marginBottom: 4 }}>Lesson {lesson.id}: {lesson.title}</h2>
        <div lang="fa" dir="rtl" style={{ fontFamily: "'Vazirmatn',serif", color: colors.purple, fontSize: '1.16rem', fontWeight: 900 }}>{lesson.fa}</div>
        <p style={{ color: '#52708c', fontSize: '.85rem', marginTop: 7, lineHeight: 1.45 }}>{lesson.subtitle}</p>
      </div>
      <ProgressDots step={step} />
      <div style={{ textAlign: 'center', color: colors.pale, fontWeight: 900, fontSize: '.78rem', marginBottom: 12 }}>{stepTitles[step]} · {step + 1} of {stepTitles.length}</div>

      {step === 0 && (
        <>
          <Card style={{ ...cardStyle, padding: 17, marginBottom: 14 }}>
            <div style={{ color: colors.blue, fontWeight: 900, marginBottom: 8 }}>Today’s goal</div>
            <ul style={{ color: '#52708c', paddingLeft: 20, lineHeight: 1.7, fontSize: '.88rem' }}>{(lesson.objectives || []).map((objective) => <li key={objective}>{objective}</li>)}</ul>
          </Card>
          {(lesson.examples || []).map((sentence, index) => <SentenceCard key={sentence.id || index} sentence={sentence} showLegend={index === 0} />)}
          <ConjugationCard conjugation={lesson.conjugation} />
          <Timeline items={lesson.timeline} />
          <Card style={{ ...cardStyle, padding: 13, textAlign: 'center', marginBottom: 14, background: 'rgba(255,248,229,.93)', borderColor: 'rgba(230,126,34,.32)' }}>
            <span style={{ color: colors.orange, fontWeight: 900 }}>🔊 Audio note: </span><span style={{ color: '#735b35', fontSize: '.82rem' }}>Recorded Level 3 sentences are still being added. The speaker uses your device’s Persian voice when available.</span>
          </Card>
          <div style={{ textAlign: 'center' }}><button className="bb" onClick={next} style={primaryButton}>Practice →</button></div>
        </>
      )}

      {step === 1 && <ChoiceActivity key={`${lesson.id}-choice`} activity={lesson.verbChoice} onComplete={advance} label={lesson.verbChoice?.label || 'Choose the correct verb'} />}
      {step === 2 && <SentenceAssembly key={`${lesson.id}-assembly`} activity={lesson.assembly} onComplete={advance} />}
      {step === 3 && <ExtraGame key={`${lesson.id}-extra`} game={lesson.extraGame} onComplete={advance} />}
      {step === 4 && <ChoiceActivity key={`${lesson.id}-review`} activity={lesson.review} onComplete={() => { onMastery(); onFinish() }} label="Quick review" />}
    </div>
  )
}

function LevelThreeMenu({ progress, onSelect, onBack }) {
  const completeCount = progress.completed.length
  return (
    <div style={{ padding: '16px 16px 70px' }}>
      <BackHeader onBack={onBack} label="← Back to lessons" />
      <h2 style={{ ...heading, color: colors.purple, fontSize: '1.55rem', marginBottom: 3 }}>{levelThreeIntro.title}</h2>
      <div lang="fa" dir="rtl" style={{ textAlign: 'center', fontFamily: "'Vazirmatn',serif", color: colors.purple, fontWeight: 900, fontSize: '1.35rem' }}>{levelThreeIntro.fa}</div>
      <p style={{ textAlign: 'center', color: '#52708c', fontSize: '.86rem', lineHeight: 1.5, margin: '8px auto 14px', maxWidth: 360 }}>{levelThreeIntro.subtitle}</p>
      <Card style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', marginBottom: 15, background: 'rgba(142,68,173,.09)', borderColor: 'rgba(142,68,173,.22)' }}>
        <span style={{ fontSize: '1.65rem' }}>🌟</span>
        <span style={{ color: colors.purple, fontWeight: 900, flex: 1 }}>{completeCount} / {levelThreeLessons.length} lessons complete</span>
        <span style={{ color: colors.orange, fontWeight: 900 }}>{Object.values(progress.stars).reduce((sum, value) => sum + value, 0)} stars</span>
      </Card>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {levelThreeLessons.map((lesson) => {
          const complete = progress.completed.includes(lesson.id)
          return (
            <button
              key={lesson.id}
              className="lift"
              onClick={() => onSelect(lesson.id)}
              style={{ ...cardStyle, padding: '13px 14px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', borderLeft: `5px solid ${complete ? colors.green : colors.purple}` }}
            >
              <span aria-hidden="true" style={{ fontSize: '1.75rem', width: 35, textAlign: 'center' }}>{lesson.emoji}</span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontWeight: 900, color: colors.ink }}>Lesson {lesson.id}: {lesson.title}</span>
                <span lang="fa" dir="rtl" style={{ display: 'block', fontFamily: "'Vazirmatn',serif", fontSize: '.93rem', color: colors.purple, marginTop: 2 }}>{lesson.fa}</span>
                <span style={{ display: 'block', color: colors.pale, fontSize: '.73rem', marginTop: 3 }}>{lesson.subtitle}</span>
              </span>
              <span style={{ color: complete ? colors.green : colors.purple, fontWeight: 900, fontSize: '1.25rem' }}>{complete ? '✓' : '›'}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function LevelThreeLessons({ onBack }) {
  const [lessonId, setLessonId] = useState(null)
  const [finished, setFinished] = useState(null)
  const [progress, setProgress] = useLevelThreeProgress()
  const lesson = levelThreeLessons.find((item) => item.id === lessonId)

  const recordMastery = () => {
    if (!lesson) return
    const key = lesson.masteryKey || `lesson-${lesson.id}`
    setProgress((current) => ({
      ...current,
      attempts: current.attempts + 1,
      correct: current.correct + 1,
      mastery: { ...current.mastery, [key]: (current.mastery[key] || 0) + 1 },
    }))
  }

  const completeLesson = () => {
    if (!lesson) return
    cheer()
    setProgress((current) => ({
      ...current,
      completed: current.completed.includes(lesson.id) ? current.completed : [...current.completed, lesson.id],
      stars: { ...current.stars, [lesson.id]: Math.max(current.stars[lesson.id] || 0, 3) },
    }))
    setFinished(lesson)
  }

  if (finished) {
    const allDone = progress.completed.includes(finished.id) && progress.completed.length === levelThreeLessons.length
    return (
      <div style={{ padding: '30px 18px 70px', textAlign: 'center' }}>
        <Card style={{ ...cardStyle, padding: 28, maxWidth: 410, margin: '0 auto' }}>
          <div style={{ fontSize: '3.4rem' }}>{allDone ? '🏆' : '🎉 🌟'}</div>
          <div lang="fa" dir="rtl" style={{ fontFamily: "'Vazirmatn',serif", color: colors.green, fontSize: '2rem', fontWeight: 900, marginTop: 8 }}>آفرین! عالی بود!</div>
          <div style={{ color: colors.purple, marginTop: 6, fontWeight: 900 }}>You completed Lesson {finished.id}: {finished.title}</div>
          <div style={{ color: '#52708c', marginTop: 7, lineHeight: 1.5, fontSize: '.88rem' }}>Three stars were saved. You can repeat any lesson whenever you like.</div>
          <button className="bb" onClick={() => { setFinished(null); setLessonId(null) }} style={{ ...primaryButton, marginTop: 20 }}>Back to Level 3</button>
        </Card>
      </div>
    )
  }

  if (lesson) {
    return <LessonJourney key={lesson.id} lesson={lesson} onBack={() => setLessonId(null)} onFinish={completeLesson} onMastery={recordMastery} />
  }

  return <LevelThreeMenu progress={progress} onSelect={setLessonId} onBack={onBack} />
}
