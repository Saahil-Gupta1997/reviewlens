// Theme rules: which topics a review mentions, and whether it complains about or praises them.
// Every theme count and the complaint ranking come from here, so a change to this file changes
// the numbers users see. Score it with eval/theme-rules/score.mjs before and after.
//
// Two vocabularies per theme, on purpose:
//   terms    how a QUESTION names the theme ("How many reviews mention login?")
//   mention  how a REVIEW talks about it, word forms and everyday phrasing included
//   gripe    review phrasing that is a complaint in itself ("please add", "crashes"), whatever
//            the words around it say
// rules-v2 used one list of whole words for both jobs, so "crash" missed "crashes" (ISS-12).
import type { Aspect, Sentiment } from "./types";

export type Theme = {
  key: string;
  label: string;
  terms: string[];
  mention: RegExp;
  gripe?: RegExp;
  /** A negative word nearby isn't a complaint about this theme; only a gripe is. */
  gripeOnly?: boolean;
  /** False where asking for one ("needs an update") isn't a complaint about the theme itself. */
  requests?: boolean;
  /** Names a circumstance ("after the update", "on my tablet"), so the complaint is often in the
   *  rest of the sentence or the next one. */
  context?: boolean;
};
const re = (...parts: string[]) =>
  new RegExp(`(?<![a-z0-9])(?:${parts.join("|")})(?![a-z0-9])`, "gi");

const CANT =
  "(?:can't|cannot|can not|couldn't|won't|wouldn't|unable to|not able to|fails? to|failed to|failing to|refus\\w+ to|doesn't|does not|don't|do not|didn't|did not|isn't|is not|aren't|no longer|never|not|impossible to|stop(?:s|ped)?|quits?)";
const ACT =
  "(?:work\\w*|load\\w*|open\\w*|start\\w*|launch\\w*|run\\w*|play\\w*|sav\\w+|send\\w*|show\\w*|display\\w*|respon\\w+|connect\\w*|recogni[sz]\\w*|detect\\w*|import\\w*|install\\w*|function\\w*|delet\\w+|read\\w*|scan\\w*|stream\\w*|download\\w*|receiv\\w+|sync\\w*|refresh\\w*|find|locate|get|accept\\w*|access|view|see|hear|add|search|give|upload\\w*|updat\\w+|edit|reply|rotate|log ?in|sign ?in|switch\\w*|chang\\w+|remov\\w+)";

/** "doesn't <verb>": the app failing at something, bar verbs about the user, wants or options. */
const DOESNT =
  "(?:doesn't|does not|won't|will not|isn't|is not|aren't|are not)(?: (?:even|always|properly|really|ever|actually))* (?!(?:have|need|require|support|allow|offer|provide|include|know|think|like|want|mind|matter|care|understand|cost|disappoint|regret|bother|hurt|take|make|look|mean|seem|feel|believe|use|being|going|nothing|anything|having|lacking|missing|asking|amazing|charging|drain|crash|freeze|lag|break|annoy|fail|waste|interfere|slow|hang|spam|track|control|sell|collect|compare|bug|complicate|clutter|let|get)\\b)(?:[a-z]+ing|(?<=(?:n't|not) (?:(?:even|always|properly|really|ever|actually) )*)(?<!(?:is|are)(?:n't| not) )[a-z]+)";

/** "not switching", "keeps reverting", "never turns on", "unable to register". */
const NOT_DOING =
  "(?:not (?!going|being|having|trying|asking|saying|using|looking|lacking|wanting|knowing|complaining|disappoint|only|everything|anything|nothing|interest|surpris|bother|track|sell|collect|censor)[a-z]+ing|keeps (?!getting better|improving|working|adding|going|updating|me |it |my )[a-z]+ing|never (?:works?|turns?|loads?|opens?|connects?|updates?|remembers?|shows?|finds?|lets?)|unable to (?!say|fault|live)[a-z]+)";
/** "can't turn it off", "wouldn't let me type", "didn't go off". */
const COULDNT =
  "(?:(?:can't|cannot|can not|couldn't) (?:even |seem to |really )?(?!wait|live|beat|complain|fault|go wrong|say|believe|recommend|imagine|get enough|stress|express|thank|help but|stand|afford|remember|tell|understand|figure|be|do without|find|change|alter|customi|edit|choose|select|sort|filter|resize|move|contact|reach|report|see any|ask|rate|add|compare|do that|do this)[a-z]+|(?:won't|wouldn't|doesn't|does not|didn't|did not|not|never) (?:even )?let (?:me|you|us)(?! down)|(?<!\\bi )(?:didn't|did not|never did) (?!have|need|know|like|want|mind|think|crash|disappoint|expect|realize|realise|ask|get it|let)[a-z]+)";
const ANDROID =
  "(?:lollipop|mar?sh?m[ae]llow|nougat|kit ?kat|jelly ?bean|oreo|android|[4-8]\\.\\d)";

export const TAXONOMY: Theme[] = [
  {
    key: "login",
    label: "Login & authentication",
    terms: [
      "login",
      "log in",
      "sign in",
      "sign-in",
      "authentication",
      "password",
      "signing in",
    ],
    mention: re(
      "log(?:ged|ging)?[ -]?(?:in|on|out|into)",
      "logins?",
      "sign(?:ed|ing)?[ -](?:in|up|out)",
      "authenticat(?:ion|e|ing|ed)",
      "passwords?",
      "passcodes?",
      "verif(?:y|ied|ication)(?: codes?)?",
      "(?:sms|activation|login|confirmation|security) codes?",
      "(?:two|2)[ -]?(?:factor|step)",
      "2fa",
      "registration",
      "(?:can't|cannot|won't let me|unable to|not able to) (?:register|verify)",
      "locked out",
      "(?:in|into|to|access|recover|lost|losing|blocked|add|locked) (?:my|your|an?|the|their) accounts?",
    ),
  },
  {
    key: "performance",
    label: "Speed & performance",
    terms: [
      "performance",
      "slow",
      "lag",
      "freeze",
      "loading",
      "load time",
      "speed",
      "sluggish",
      "latency",
      "fast",
      "responsive",
    ],
    mention: re(
      "performance",
      "slow(?:er|est|ly|s|ed|ing)?",
      "lag(?:s|gy|ging|ged)?",
      "fr(?:ee|o)z(?:e|es|en|ing)",
      "hang(?:s|ing)?",
      "hung",
      "loading",
      "load times?",
      "speed(?:y|s)?",
      "sluggish",
      "latency",
      "fast(?:er|est)?",
      "quick(?:er|ly)?",
      "responsive",
      "smooth(?:ly|er)?",
      "takes? (?:forever|ages|so long|too long|a long time|\\w+ (?:seconds|minutes))",
    ),
    gripeOnly: true,
    gripe: re(
      "slow(?:er|est|ly|s|ed|ing)?",
      "lag(?:s|gy|ging|ged)?",
      "fr(?:ee|o)z(?:e|es|en|ing)",
      "tak(?:es?|ing) (?:forever|ages|so long|too long|a long time|(?:like |about |over )?\\d+ (?:seconds|minutes|mins|secs))",
      "(?:long|huge) (?:delays?|wait)",
      "(?:takes?|taking)(?: \\w+){0,4} (?:seconds|minutes|mins|secs) to",
      "un-?optimi[sz]ed",
      "delay to open",
      "hang(?:s|ing)",
      "loading forever",
      "(?:not|isn't|less) (?:very |so |as )?(?:fast|responsive|smooth|quick)",
      "(?:poor|bad|declining|terrible) performance",
    ),
  },
  {
    key: "reliability",
    label: "Crashes & reliability",
    terms: [
      "crash",
      "crashes",
      "bug",
      "bugs",
      "error",
      "reliable",
      "reliability",
      "unstable",
      "stability",
      "broken",
    ],
    mention: re(
      "crash\\w*",
      "bug(?:s|gy|ged)?",
      "glitch\\w*",
      "errors?",
      "(?:un)?reliab\\w+",
      "(?:un)?stab(?:le|ility)",
      "broken?",
      "breaks",
      "disconnect\\w*",
      "works? (?:great|well|fine|perfect\\w*|flawless\\w*|good|as|like|on|for|so|really|just|every|smooth\\w*|amazing\\w*|excellent\\w*|awesome|properly|better)",
      "(?:really|just|it|always|still|actually|that) works",
      "flawless\\w*",
      "(?:no|not|never|without|zero)(?: \\w+){0,3} (?:issues?|problems?|troubles?)",
    ),
    gripe: re(
      "crash\\w*",
      "force[ -]?clos\\w*",
      "bug(?:s|gy|ged)?",
      "glitch\\w*",
      "errors?",
      "unstable",
      "unreliable",
      "broken?",
      "breaks",
      "buggy",
      "stuck",
      "unusable",
      "(?:has |had |just |suddenly |randomly )stopped",
      "(?:stops|stopped|stop) (?:\\w+ )?(?:work\\w*|play\\w*|respond\\w*|load\\w*|send\\w*|receiv\\w*|connect\\w*|updat\\w*|sync\\w*)",
      "(?:keeps?|kept) (?:stopping|closing|failing|saying|asking|telling|restarting|skipping|popping)",
      "(?:blank|black|white) (?:screen|page)",
      "skip(?:s|ping)",
      "cuts? (?:off|out)",
      "nothing (?:happens|shows|works|loads)",
      "(?:have|had) to (?:restart|reboot|reinstall|re-install)",
      "(?:not|never|stopped) getting (?:any|my|the)",
      "(?:has|had|unfortunately)(?: \\w+){0,2} stopped",
      "not working",
      "fail(?:s|ed|ing|ure|ures)?",
      `${CANT}(?: (?:even|always|properly|really|ever|let me|be able to|seem to|to))*(?: \\w+)? ${ACT}`,
      "used to work",
      DOESNT,
      NOT_DOING,
      COULDNT,
      "(?:only|barely|hardly|rarely|sometimes|half) works",
      "refuses? to",
      "(?:went|goes|gone|turned|turns|gets?|became) (?:\\w+ )?(?:white|black|blank|funny|weird|crazy|haywire)",
      "(?:is|are) (?:reversed|backwards|inverted)",
      "mess(?:es|ed|ing)? (?:\\w+ )?up",
      "(?:randomly|suddenly|constantly|just|always) (?:clos\\w+|quits?|exits?|restarts?|shuts?)",
      "(?:please|pls|plz|needs?|must|hope\\w*)(?: \\w+){0,4} fix(?:ed|ing|es)?",
      "fix (?:this|it|that)",
      "no (?:go|luck)",
      "(?:shows?|appears?|displays?|sends?|show up)(?: \\w+)? (?:twice|double|duplicate\\w*)",
      "fc'?s",
      "ignores",
      "(?:is|are|link is|links are) dead",
      "useless",
      "(?:an?|the|this|these|any|many|lots? of|few|some|same|annoying|big|major|constant|have|has|having|had|with|fix)(?: \\w+)? (?:issues?|problems?)(?! (?:with )?(?:the |my |it )?(?:sync|push|connect|notif))",
      "malfunction\\w*",
      "acting up",
      "(?:gives?|shows?|says?|saying|is|goes|went|something|the) wrong",
      "incorrect\\w*",
      "invalid",
    ),
  },
  {
    key: "connectivity",
    label: "Connectivity & sync",
    context: true,
    terms: [
      "wifi",
      "wi-fi",
      "bluetooth",
      "connection",
      "connectivity",
      "internet",
      "sync",
      "syncing",
      "network",
    ],
    mention: re(
      "wi[- ]?fi",
      "mobile ?data",
      "refresh\\w*",
      "(?:not|n't|never|won't) (?:\\w+ )?updat(?:e|ing)",
      "bluetooth",
      "(?:re)?connect(?:s|ed|ing|ion|ions|ivity)?",
      "internet",
      "(?:auto)?sync\\w*",
      "networks?",
      "servers?",
      "offline",
      "streaming",
      "buffer(?:s|ing|ed)?",
      "push (?:issues?|mail|email|doesn't|not|stopped)",
      "poll(?:s|ing)",
      "fetch\\w*",
      "time(?:d|s)?[ -]?outs?",
      "(?:not|stopped|n't|no longer|never)(?: \\w+){0,2} (?:receiv\\w+|refresh\\w*|retriev\\w+|get(?:ting)? (?:any |my |new |the )*(?:e?mails?|messages?))",
      "(?:e?mails?|messages?)(?: \\w+)? (?:not|don't|doesn't|won't|never|aren't) (?:\\w+ )?(?:arriv\\w+|com\\w+|download\\w*|deliver\\w*|send\\w*|sent|show\\w*)",
      "(?:4g|lte|3g)",
    ),
  },
  {
    key: "notifications",
    label: "Notifications & alerts",
    terms: ["notification", "notifications", "alerts"],
    context: true,
    mention: re("notif\\w+", "alerts", "badges?", "led (?:colou?rs?|light|notification)"),
    gripe: re(
      "(?:no|disable|turn(?:ing)? off|stop|hate|annoying|spam\\w*|missing|without)(?: \\w+){0,4} notif\\w+",
    ),
  },
  {
    key: "updates",
    label: "Updates & new versions",
    terms: ["update", "updates", "new version", "upgrade"],
    context: true,
    requests: false,
    mention: re(
      `(?<!(?:not|n't|to|be|needs?|gets?|please|${ANDROID}|phone|event|os|system) )updat(?:e|ed|es|ing)(?! ?:| needed| required| (?:the|my|this) (?:rating|review|stars?)|(?: \\w+){0,3} ${ANDROID}| my (?:phone|device|tablet))`,
      `(?<!(?:${ANDROID}|phone|os|system) )upgrad(?:e|ed|es|ing)(?! (?:my |to a |to an )?(?:phone|device|tablet)|(?: \\w+){0,3} ${ANDROID})`,
      "(?:new|newer|newest|latest|last|recent|current|previous|old|older) (?:version|release|build|change)s?",
      "v ?\\d+\\.[\\dx.]+",
      "(?:this|prior|earlier) version",
      "changes (?:you|they|made)",
      "new (?:ui|design|layout|look|interface|icon|scrolling|feature)",
    ),
    gripe: re(
      "(?:until|since|after|ever since)(?: \\w+){0,4} (?:updat\\w+|upgrad\\w+|new version|latest version)(?: \\w+){0,8} (?:no longer|not|can't|won't|doesn't|stopped|crash\\w*|slow\\w*|worse|broken?|fail\\w*|lost|gone)",
      "(?:updat\\w+|upgrad\\w+|version)(?: \\w+){0,3} (?:ruined|broke|killed|destroyed|messed|sucks|worse|removed|screwed)",
      "(?:bring back|want|go back to|give (?:me|us) back|prefer|revert to|reverted to)(?: \\w+){0,2} (?:old|older|previous|last)(?: version)?",
    ),
  },
  {
    key: "usability",
    label: "Ease of use",
    terms: [
      "navigation",
      "navigate",
      "interface",
      "confusing",
      "intuitive",
      "easy to use",
      "usability",
      "user friendly",
      "user-friendly",
    ],
    mention: re(
      "navigat\\w+",
      "interface",
      "confus\\w+",
      "(?:un)?intuitive",
      "eas(?:y|ier|iest|ily)",
      "(?:hard|difficult) to",
      "usability",
      "user[ -]?friendly",
      "simpl(?:e|er|est|icity)",
      "complicated",
      "cumbersome",
      "clunky",
      "convenient",
      "inconvenient",
      "awkward",
      "learning curve",
      "figure out",
      "straight ?forward",
      "clums\\w+",
    ),
    gripe: re(
      "confus\\w+",
      "clums\\w+",
      "accident(?:al)?ly",
      "(?:extra|too many|more|several) (?:taps?|clicks?|steps?)",
      "(?:gets?|getting) in the way",
      "unintuitive",
      "complicated",
      "cumbersome",
      "clunky",
      "inconvenient",
      "awkward",
      "(?:can't|cannot|couldn't|hard to|impossible to) (?:figure|find out|understand|navigate)",
      "(?:don't|do not) (?:understand|get) (?:how|why|what)",
      "how (?:do|can|am) (?:i|you|we)",
      "how to (?:make|use|get|set|do|work|open|start|turn|change)",
      "(?:don't|do not|dont|no idea|not sure) (?:know )?(?:how|what)",
      "(?:can|could|please)(?: \\w+){0,2} explain",
      "where (?:is|are|do|can|did)",
      "not (?:very |so |at all |that )?(?:intuitive|user[ -]?friendly|easy|clear|obvious)",
      "fussy",
      "(?<=^(?:\\w+ ){0,3})how to \\w+",
      "no idea (?:what|how|why)",
      "unable to find",
      "too sensitive",
      "bewilder\\w*",
      "(?:don't|do not|didn't) get it",
      "fiddly",
      "tedious",
      "(?:where|what) (?:is|are|do i)(?: \\w+){0,3} (?:button|menu|setting|option)s?",
      "(?:hard|difficult) to (?:use|find|see|navigate|read)",
    ),
  },
  {
    key: "design",
    label: "Look & design",
    terms: ["design", "layout", "dark mode", "font"],
    mention: re(
      "design\\w*",
      "layouts?",
      "ui",
      "gui",
      "(?:dark|night|black|light) (?:mode|theme)",
      "themes?",
      "fonts?",
      "(?:the|an?|app|new|old|your|its) icon",
      "logo",
      "background colou?rs?",
      "backgrounds",
      "stretched",
      "colou?rs?",
      "ugly",
      "hideous",
      "beautiful\\w*",
      "sleek",
      "elegant",
      "(?:new|updated|fresh|dated|better|old) looks?",
      "looks? (?:and feel|nice|great|good|better|bad|awful|dated|outdated|old|ugly|like)",
      "material design",
      "landscape",
      "screen rotation",
      "auto ?rotate",
    ),
    gripe: re(
      "ugly",
      "hideous",
      "(?:out)?dated (?:ui|look|design|interface)",
      "looks? (?:\\w+ )?(?:bad|awful|dated|outdated|old|ugly|weird|out of date)",
      "(?:ui|gui|interface|design|look|layout|icon|logo|theme)(?: \\w+){0,3} (?:old|dated|outdated|bland|boring|poor|bad|awful|terrible|clunky|weak|moderni[sz]ed)",
      "(?:old|dated|outdated|bland|boring|poor|bad|awful|terrible|generic)(?: \\w+)? (?:ui|gui|interface|design|look|layout|icon|logo)",
      "(?:needs?|could use|lacks?|want|please)(?: \\w+){0,3} (?:material|design|redesign|makeover|facelift|dark (?:mode|theme)|night mode|new (?:icon|look|logo|ui))",
      "(?:too|very|so) (?:small|big|large|tiny|bright|dark) (?:to (?:read|see)|font|text|screen)",
      "(?:font|text|icons?|buttons?|letters)(?: \\w+){0,2} too (?:small|big|large|tiny)",
      "(?:hate|dislike|don't like|not a fan of|bring back|change back|fix)(?: \\w+){0,4} (?:look|design|layout|icons?|logo|ui|interface|theme|colou?rs?)",
      "(?:doesn't|don't|does not) look (?:good|nice|right)",
      "(?:overlap|overlaps|overlapping|covers?|covering|under|behind)(?: \\w+){0,2} (?:keyboard|screen|keys|buttons?|text|menu)",
      "landscape",
      "screen rotation",
      "auto ?rotate",
      "cropping",
      "white ?space",
      "(?:hard|difficult|impossible) to read",
      "(?:whole|entire|half the|too much) (?:screen|space)",
      "empty space",
    ),
  },
  {
    key: "features",
    label: "Missing features & options",
    terms: ["feature", "features", "missing feature", "customization"],
    mention: re(
      "features?",
      "(?:un)?customi[sz]\\w+",
      "configurable",
      "options?",
      "settings?",
      "versatile",
      "powerful",
      "functionality",
      "functions",
    ),
    gripeOnly: true,
    gripe: re(
      "(?:pleas\\w*|plz+|pls|kindly|just|hope (?:they|you))(?: \\w+)? (?:add|include|make|allow|give|let|provide|bring|implement|enable|put|support|consider|integrate)",
      "(?:would|it'd|i'd)(?: \\w+){0,2} (?:like|love) (?:to (?!thank|recommend|say|give|know|use|keep)\\w+|some|it if|more|an?|if|having)",
      "be (?:even |so |very |really )?(?:nice|great|good|cool|awesome|perfect|better|handy) (?:if|to (?:have|see|be able)|with)",
      "would be (?:so |very |really |even |pretty )?(?:cool|nice|handy|better|useful|helpful)",
      "(?:if|where) (?:there (?:was|were|is)|it (?:has|had)|i can|you could)",
      "(?:could|can|would) (?:you|u|we)(?: \\w+){0,2} (?:add|make|include|put|have|get)",
      "missing (?:the|one|only|just|crucial|basic)",
      "(?:barely|hardly) any",
      "not (?:much|many|a lot of) (?:things|options|features|choices|to)",
      "make (?:\\w+ ){1,5}(?:bigger|smaller|larger|thinner|easier)",
      "(?:doesn't|does not|didn't|won't|will not|not|without) (?:\\w+ )?(?:support|accept|include)",
      "(?:would|it'd|i'd)(?: \\w+)? (?:be|like|love)(?: \\w+){0,3} (?:nice|great|good|better|helpful|useful|perfect|awesome|handy|if|to see|to have|option|ability)",
      "(?:my|only|one) recommendation",
      "wish(?:ed)?(?! (?:it|this|they|you) (?:work|would work|did|was|were))",
      "lack(?:s|ing)?(?! (?:of (?:security|info|information|support|respect|testing)|in the (?:design|ui|look)))",
      "missing(?: an?| the| some)? (?:feature|option|function\\w*|button|setting)s?",
      "no (?:option|ability|button|setting|support for|search|choice|\\w+ support)",
      "no (?:\\w+ )?way (?:to|of) (?!fix|contact|reach|report|tell|know)\\w+",
      "(?:needs?|needed|wants?) (?:an?|to have|to be able|more|some|better)(?: \\w+){0,2} (?:feature|option|button|setting|search|support|function\\w*|mode|way|widget)s?",
      "should (?:have|be able|add|allow|include|give|let|support|also)",
      "(?:could|can) (?:you|we|u) (?:please |also )?(?:add|get|have|make|include|put)",
      "bring back",
      "suggest(?:ion|ions)?",
      "(?:option|ability|way|setting) to (?:turn|disable|change|choose|select|set|opt|hide|remove|delete|add|control|sort|block)",
      "(?:doesn't|does not|didn't|can't|cannot) (?:support|allow|offer|provide|include)",
      "(?:doesn't|does not) have (?:an?|any|the)(?! (?:lot|ads?|adverts?|problem|issue|bug|single)s?)",
      "(?:add|adding|want|need)(?: \\w+){0,3} (?:feature|option|support|button|setting|mode)s?",
      "(?:let|allow) (?:me|us|users) (?:to )?(?:disable|choose|change|turn|select|set)",
      "if (?:only|they (?:add|would)|you (?:add|could|would|can))",
      "still no",
      "not supporting",
      "needs? (?:to (?:include|have|add|be able)|different|tighter|better|an? \\w+ (?:option|button|mode|feature))",
      "(?:\\w+) integration",
      "(?:cannot|can't|can not|unable to) (?:add|alter|change|customi[sz]e|edit|choose|select|sort|filter|resize|move)",
      "any way",
      "why no \\w+",
      "needs (?!to|work|improve|fix|updat|love|help|polish|bug|nothing|no|and|for|in|are|is|when|as|so|with|of|on|it|i|this|that|but|very|perfect|permission|major|serious)\\w+",
      "(?:still |only thing |things? |features? )missing",
      "(?:is|are|it's) missing",
      "missing (?:features?|icons|functions?|options?)",
      "(?:needs?|could use)(?: \\w+)? (?:the|support|some|more)(?! (?:\\w+ )?(?:work|improvement|love|help|bug|fix\\w*|polish))",
      "more \\w+(?: \\w+)? would",
      "could (?:it|this)(?: \\w+)? be (?:updated|made|added|changed)",
      "would (?:make|totally|really make)",
      "as soon as (?:they|the|you|this)",
      "when (?:are|will)(?: \\w+){0,2} (?:getting|add|get|have|support)",
      "(?:what|how|wat) about",
      "make (?:it|this)(?: \\w+)? available",
      "(?:what|one thing|only thing|thing) (?:i|i'd|we) (?:\\w+ )?miss",
      "\\w+ support please",
      "don't (?:yet )?have (?:an? )?(?:icons?|option|way)",
      "having to (?:go|use|open|switch)",
      "instead of having to",
      "used to (?:be|have|show|see)(?: \\w+){0,2} (?:in|on|at) the",
      "any chance (?:of|to|you)",
      "will (?:you|they|there)(?: ever)? (?:add|be|support)",
      "is (?:it|there)(?: \\w+)? (?:possible|a way|any way|an option)",
      "(?:only|one|my|feature) (?:suggestion|request|wish)",
      "(?:needs|requires?) (?:auto\\w*|an?|more|better)",
      "(?<!they |they just |just |recently |have |you |now )add (?:an?|the|more|some|support|this|option|ability|back|games?|dark|night|password)",
      "(?:could|can|would)(?: \\w+){0,3} (?:improve|be improved|add)",
      "more (?:options|features|settings|formats|languages|choices|themes|control)",
    ),
  },
  {
    key: "compatibility",
    label: "Device & system compatibility",
    terms: ["compatibility", "compatible", "tablet", "sd card"],
    context: true,
    mention: re(
      "(?:in)?compatib\\w+",
      "samsung",
      "alcatel",
      "micromax",
      "zte",
      "acer",
      "nokia",
      "oppo",
      "vivo",
      "kindle",
      "chromebook",
      "tab ?\\d\\w*",
      "(?:my|the) (?:note|tab)",
      "galaxy",
      "nexus(?: \\w+)?",
      "google pixel",
      "htc",
      "lg [a-z]?\\d+\\w*",
      "moto(?:rola)?(?: \\w)?",
      "sony",
      "xperia",
      "huawei",
      "oneplus",
      "xiaomi",
      "lenovo",
      "asus",
      "(?:s[3-9]|note ?\\d)(?: ?edge| ?plus| ?mini)?",
      "android (?:[4-8](?:\\.\\d)*|wear|tv|os)",
      "(?:v|version|os|running|on|with)\\.? ?[4-8]\\.\\d(?:\\.\\d)*",
      "kit ?kat",
      "lollipop",
      "mar?sh?m[ae]llow",
      "nougat",
      "dual sim",
      "tablets?",
      "(?:external )?sd ?cards?",
      "chromecast",
      "launchers?",
      "cm ?\\d+",
      "cyanogen\\w*",
      "(?:custom )?roms?",
      "(?:ios|iphone|ipad|windows|mac|linux|pc|desktop) (?:version|app|client|support)",
      "(?:on|for|with) (?:my|any|this|the) (?:new |old |other |previous |current )?(?:phone|device|droid)",
      "new (?:phone|device|tablet)",
      "(?:latest|newest|new) android",
      "(?:android )?wear",
    ),
  },
  {
    key: "data",
    label: "Lost or damaged data",
    terms: ["data loss", "lost data", "deleted"],
    mention: re(
      "(?:lost|losing|erased|wiped)(?: \\w+)? (?:my|all|everything|every)(?: \\w+)?",
      "data loss",
      "corrupt\\w*",
      "(?:disappear|vanish)\\w*",
      "(?:deletes|erases) (?:my|all|the|text|every\\w*)",
    ),
    gripe: re(
      "(?:lost|loses?|losing|erase[sd]?|wipe[sd]|deletes|remove) (?:\\w+ ){0,2}(?:data|files?|settings|accounts?|keys|codes?|photos?|messages?|history|books?|drafts?|everything)",
      "(?:my|all|the)(?: \\w+)? (?:data|files?|settings|accounts?|codes?|photos?|messages?|history|books?|drafts?)(?: \\w+){0,2} (?:lost|gone|deleted|wiped|erased|missing)",
      "data loss",
      "corrupt\\w*",
      "(?:disappear|vanish)\\w*",
    ),
  },
  {
    key: "content",
    label: "Content & accuracy",
    terms: ["content", "accuracy", "articles"],
    mention: re(
      "contents?",
      "articles?",
      "(?:in)?accura\\w+",
      "information",
      "informative",
      "bias(?:ed)?",
      "unbiased",
      "propaganda",
      "stories",
      "coverage",
      "translations?",
      "guides?",
      "instructions?",
      "tutorials?",
      "manuals?",
    ),
    gripe: re(
      "bias(?:ed)?",
      "propaganda",
      "inaccura\\w+",
      "misinformation",
      "misleading",
      "one[ -]sided",
      "(?:your|their|political) (?:agenda|opinions?|politics)",
      "(?:far|extreme|too) (?:left|right)(?!\\w)",
      "(?:left|right)[ -]wing",
      "not (?:\\w+ )?enough \\w+",
      "(?:too|very|really|rally|so) (?:few|less|limited) \\w+",
      "(?:limited|poor|small) (?:selection|choice|amount|variety|content|collection)",
      "(?:isn't|not) (?:\\w+ )?(?:accurate|correct|right)",
      "seems? (?:off|inaccurate|incorrect)",
      "no (?:\\w+ )?(?:results?|instructions?|information|info|manuals?|guides?|content|articles?)",
      "more (?:\\w+ )?(?:tutorials?|articles?|content|stories|guides?|instructions?)",
      "(?:missing|lacks?|lacking) (?:\\w+ )?(?:info\\w*|content|articles?|guides?|instructions?)",
    ),
  },
  {
    key: "export",
    label: "Saving, sharing & exports",
    terms: ["export", "exports", "download", "report", "reporting"],
    mention: re(
      "exports?",
      "exporting",
      "report(?:s|ing)",
      "(?:share|sharing)(?: \\w+)? (?:files?|photos?|videos?|articles?|links?|them|it|to)",
      "(?:ability|inability|able) to (?:share|save|export)",
      "back(?:ing)?[ -]?ups?",
      `${CANT}(?: \\w+)? (?:save|download|export|share)`,
    ),
  },
  {
    key: "ads",
    label: "Ads",
    terms: ["ads", "adverts", "advertising"],
    mention: re("ads?", "advert\\w*", "commercials", "pop[ -]?ups", "pop[ -]?up ads?"),
    gripe: re(
      "(?:too many|full of|so many|more|constant|annoying|intrusive|stupid|these|all the|with|has) (?:\\w+ )?(?:ads|adverts|advertis\\w+|pop[ -]?ups)",
    ),
  },
  {
    key: "billing",
    label: "Checkout & billing",
    terms: [
      "checkout",
      "billing",
      "payment",
      "charged",
      "charge",
      "invoice",
      "refund",
    ],
    mention: re(
      "checkout",
      "billing",
      "billed",
      "payments?",
      "charged(?: me| my| twice)?",
      "invoices?",
      "refund\\w*",
    ),
  },
  {
    key: "price",
    label: "Price & value",
    terms: [
      "price",
      "pricing",
      "expensive",
      "cost",
      "value",
      "subscription",
      "affordable",
    ],
    mention: re(
      "pric(?:e|es|ey|ing)",
      "expensive",
      "costs?",
      "value for money",
      "subscriptions?",
      "affordable",
      "(?:paid|premium|pro) (?:version|mode|plan)",
      "(?:is|it's|its|for|totally|completely|absolutely|and|best|terrific|a) free",
      "free (?:app|version|and|one|reader|solution|light|of charge|of cost)",
      "cheap\\w*",
      "worth (?:the|every|it|paying)",
    ),
    gripeOnly: true,
    gripe: re(
      "expensive",
      "overpriced",
      "(?:prices?|costs?)(?: \\w+){0,3} (?:high|too much|ridiculous|steep)",
      "(?:not|isn't) worth",
      "(?:part of|only in|only for|requires?|buy|need) (?:the |a )?(?:paid|premium|pro)(?: version| mode| plan)?",
    ),
  },
  {
    key: "support",
    label: "Customer support",
    terms: [
      "support",
      "customer service",
      "staff",
      "agent",
      "help desk",
      "helpdesk",
    ],
    mention: re(
      "(?:customer|tech|technical|email|live|contact|contacted|emailed|their|your|the) support",
      "support (?:team|staff|agent|desk|is|was|isn't|wasn't|never|replied|took|has|resolved|helped)",
      "customer (?:service|care)",
      "staff",
      "agents?",
      "help ?desk",
      "(?:no|never|any|quick|fast)(?: \\w+)? (?:reply|response|replies|responses|answer)",
      "nobody (?:replies|responds|answers)",
      "abandon\\w*",
      "unanswered",
      "unresponsive",
      "dev(?:eloper)?s?(?: \\w+){0,3} (?:respon\\w+|repl\\w+|listen\\w*|ignor\\w+|care|given up|gave up|abandon\\w+)",
    ),
    gripe: re(
      "(?:no|never)(?: \\w+)? (?:reply|response|replies|responses|answer)",
      "nobody (?:replies|responds|answers)",
      "(?:is|looks?|seems?|been|was)(?: \\w+){0,2} abandon\\w*",
      "unanswered",
      "unresponsive",
      "not (?:reply|respond|answer)ing",
      "(?:can't|cannot|never|didn't|couldn't) get (?:any )?(?:support|help|answer|reply|response)",
      "reported(?: \\w+){0,8} (?:isn't|not) fixed",
      "(?:emailed|contacted|wrote|written|reported)(?: \\w+){0,6} (?:no|never|nothing|not|still|ignored)",
      "(?:can't|cannot|no way to|unable to) (?:contact|reach|report)",
      "waiting for (?:a |an |the )?(?:fix|update|reply|response)",
      "dev(?:eloper)?s?(?: \\w+){0,3} (?:ignor\\w+|given up|gave up|don't care|never)",
      "(?:need|better|no|proper) (?:\\w+ )?(?:testing|qa)",
    ),
  },
  {
    key: "privacy",
    label: "Privacy & security",
    terms: ["privacy", "security", "permissions", "spam"],
    mention: re(
      "privacy",
      "private",
      "(?:in)?secur(?:e|ed|ity|ely)",
      "permissions?",
      "hacked",
      "spam\\w*",
      "scam\\w*",
      "(?:en|de)crypt\\w*",
      "spy\\w*",
      "virus\\w*",
      "malware",
      "cert(?:s|ificates?)?",
      "un(?:safe|secure)",
    ),
    gripe: re(
      "insecure",
      "un(?:safe|secure)",
      "less secure",
      "hacked",
      "spam\\w*",
      "scam\\w*",
      "spy\\w*",
      "virus\\w*",
      "malware",
      "(?:more|too many|unnecessary|all these) permissions?",
    ),
  },
  {
    key: "battery",
    label: "Battery & resource use",
    terms: ["battery", "charging", "charger", "charge life"],
    mention: re(
      "batter(?:y|ies)",
      "charging",
      "charger",
      "charge life",
      "power (?:consumption|usage|hungry|drain)",
      "resource[ -]hungry",
      "(?:storage|mobile|phone|internal|disk) (?:space|memory)",
      "memory hog",
      "bloat(?:ed|ware)",
      "data usage",
      "wake ?locks?",
      "(?:uses?|using|takes?|eats?|hogs?) (?:\\w+ ){0,4}(?:memory|ram|cpu|resources|storage|space|data|bandwidth)",
      "overheat\\w*",
    ),
    gripe: re(
      "(?:drain|eat|kill|destroy|hog|suck)\\w*(?: \\w+){0,4} batter(?:y|ies)",
      "(?:takes|uses) (?:up )?(?:all|a lot|too much)(?: \\w+){0,3} batter(?:y|ies)",
      "memory hog",
      "bloat(?:ed|ware)",
      "batter(?:y|ies)(?: \\w+){0,2} (?:drain\\w*|hog|hungry|killer|eater)",
      "power (?:consumption|hungry|drain)",
      "resource[ -]hungry",
      "overheat\\w*",
      "(?:hogs?|eats?|too much|lots? of|uses? more)(?: \\w+){0,3} (?:memory|ram|cpu|resources|storage|space|data|bandwidth|battery)",
    ),
  },
  {
    key: "sound",
    label: "Sound & noise",
    terms: ["sound", "audio", "noise", "noisy", "quiet", "speaker", "volume"],
    mention: re(
      "(?:sound|audio|voice|call) quality",
      "nois(?:e|y)",
      "quiet",
      "speakers?",
      "volume",
      "(?:no|bad|poor|low|terrible) (?:sound|audio)(?! (?:screen|stream))",
      "microphone",
    ),
  },
  {
    key: "delivery",
    label: "Delivery & packaging",
    terms: [
      "delivery",
      "shipping",
      "package",
      "packaging",
      "arrived",
      "courier",
    ],
    mention: re(
      "(?<!on )delivery",
      "shipping",
      "packaging",
      "arrived",
      "courier",
    ),
  },
  {
    key: "quality",
    label: "Build quality",
    terms: ["quality", "durable", "flimsy", "sturdy", "defect"],
    mention: re(
      "(?:build|material|poor|good|great|high|low) quality",
      "quality (?:is|was|material\\w*|product|build)",
      "durab\\w+",
      "flimsy",
      "sturdy",
      "defect\\w*",
    ),
  },
  {
    key: "cleanliness",
    label: "Cleanliness",
    terms: ["dirty", "dust", "stain", "mold", "housekeeping"],
    mention: re("dirty", "dust\\w*", "stain\\w*", "mold\\w*", "housekeeping"),
  },
  {
    key: "food",
    label: "Food & breakfast",
    terms: ["breakfast", "food", "buffet", "meal", "restaurant"],
    mention: re("breakfasts?", "food", "buffet", "meals?", "restaurants?"),
  },
];

const NEGATIVE =
  /\b(fail\w*|broken?|breaks|crash\w*|slow\w*|lag\w*|fre?ez\w*|froze\w*|reject\w*|confus\w*|terribl\w*|awful\w*|horribl\w*|bad|badly|worse|worst|poor\w*|late|delay\w*|expensive|dirty|noisy|rude|unreliable|unhelpful|flimsy|disappoint\w*|drain\w*|overheat\w*|bug\w*|glitch\w*|error\w*|problem\w*|issue\w*|trouble\w*|difficult|hard(?![ -]?core)|stopped|stops|stuck|useless|unusable|disconnect\w*|annoy\w*|frustrat\w*|hate\w*|suck\w*|ugly|hideous|ghastly|dismal|missing|lost|losing|gone|disappear\w*|vanish\w*|garbage|crap\w*|rubbish|trash|ridiculous\w*|pain|nightmare|incorrect\w*|wrong\w*|invalid|uninstall\w*|unstable|lack\w*|impossible|unable|wast\w+|inconvenient|outdated|dated|bland|unfortunately|sadly|sucks|ruin\w*|destroy\w*|mess\w*|complain\w*|refus\w*|forc\w+|remov\w+|insecure|abandon\w*|spam\w*|hog\w*|irritat\w*|regret\w*|clumsy|weak|forever|worthless|pathetic|unacceptable|disaster|horrendous\w*|horrific|stupid|downside|constantly|keeps)\b/g;
const POSITIVE =
  /\b(fast\w*|quick\w*|reliable|simpl\w+|smooth\w*|clear|eas\w+|intuitive|excellent|great\w*|good|love\w*|helpful|clean|quiet|affordable|sturdy|durable|perfect\w*|responsive|stable|fine|okay|works|working|best|awesome|amazing|fantastic|wonderful|nice\w*|brilliant|beautiful\w*|elegant|superb|like|enjoy\w*|useful|handy|secure|free|thank\w*|happy|impress\w*|favou?rite|better|improved|flawless\w*|unbiased|convenient)\b/g;
const NEGATED =
  /(?:(?:\b(?:not|never|without|no longer|cannot|hardly)|n't)\s+(?:\w+\s+){0,2}|\b(?:no|zero)\s+(?:\w+\s+)?)$/;
const FAILURE = new RegExp(
  `${CANT}\\s+(?:\\w+\\s+){0,2}?(?:work|load|open|connect|respond|arrive|save|play|sync|send|receive|show|find|see|log|sign|use|recogni[sz]e|detect|let|allow|support)\\w*`,
);
const NOT_A_FAILURE =
  /n't (?:live without|beat|go wrong|complain|wait|recommend|get enough|find (?:a )?better)|no (?:problems?|issues?|complaints?|ads|bugs)|not only|nothing (?:bad|wrong)|hard to beat|let'?s? (?:me|you|us) down/;
const EXCESS =
  /\btoo (?:long|much|short|little|high|expensive|small|big|late|slow|many)\b|\bnot (?:work|load|connect|respond|arriv)/;

/** Lower case, plain apostrophes, "cant"/"wont" as contractions, "u"/"ur"/"plz" spelled out. */
function normalise(text: string) {
  return text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(
      /\b(can|won|don|doesn|didn|isn|wasn|aren|weren|couldn|wouldn|shouldn|hasn|haven)t\b/g,
      "$1't",
    )
    .replace(/\bu\b/g, "you")
    .replace(/\bur\b/g, "your")
    .replace(/\b(?:plz+|pls|plse)\b/g, "please");
}
const count = (text: string, words: RegExp, negated: (hit: boolean) => void) => {
  for (const m of text.matchAll(words))
    negated(NEGATED.test(text.slice(Math.max(0, m.index - 32), m.index)));
};
const REQUEST =
  /\b(?:needs? (?:to (?:be|fix|improve|add|have|work|get)|an?|more|better|some|work|improve\w*|material)|could (?:be|use|have|look)|should|(?:could|can) (?:you|u)|would (?:be (?:nice|great|good|better|cool)|like|love)|wish|please|pls|plz|hope\w*|used to|anymore|any more|instead of|only (?:issue|problem|complaint|thing|downside|request))\b/;
const FAILING = new RegExp(`(?:${DOESNT}|${NOT_DOING})`);
function sentimentOf(x: string, requests = true): Sentiment {
  let neg = 0,
    pos = 0;
  count(x, NEGATIVE, (negated) => (negated ? pos++ : neg++));
  count(x, POSITIVE, (negated) => (negated ? neg++ : pos++));
  if (!NOT_A_FAILURE.test(x) && FAILURE.test(x)) neg += 2;
  else if (!NOT_A_FAILURE.test(x) && FAILING.test(x)) neg++;
  if (EXCESS.test(x)) neg++;
  if (requests && REQUEST.test(x)) neg++;
  return neg > 0 && neg >= pos
    ? "negative"
    : pos > neg
      ? "positive"
      : "neutral";
}
/** The words around a match, so one long unpunctuated sentence isn't judged as a whole. */
function around(clause: string, start: number, end: number, words = 9) {
  const before = clause.slice(0, start).split(/\s+/).slice(-words).join(" "),
    after = clause.slice(end).split(/\s+/).slice(0, words).join(" ");
  return `${before} ${clause.slice(start, end)} ${after}`.trim();
}

export function hasTerm(text: string, term: string) {
  return new RegExp(
    `(?:^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-z0-9])`,
    "i",
  ).test(text);
}

/**
 * Themes a review mentions, each with one sentiment and the clause that shows it. A complaint
 * outranks praise within a theme. A neutral mention in a 1-2 star review counts as a complaint:
 * the rating is the customer's own verdict.
 */
export function classifyAspects(
  text: string,
  rating: number | null = null,
): Aspect[] {
  const clauses = text
      // A period between digits ("4.3", "2.5x") is not a clause boundary.
      .split(
        /(?:[!?;\n]+|\.+(?!\d)|\bbut\b|\bhowever\b|\balthough\b|\bwhereas\b|\bexcept\b)/i,
      )
      .map((x) => x.trim())
      .filter(Boolean)
      .map((original) => ({ original, plain: normalise(original) })),
    out: Aspect[] = [];
  for (const theme of TAXONOMY) {
    const found: { sentiment: Sentiment; evidence: string }[] = [];
    for (const [i, { original, plain }] of clauses.entries()) {
      for (const m of plain.matchAll(theme.mention)) {
        let sentiment = sentimentOf(
          around(plain, m.index, m.index + m[0].length),
          theme.requests,
        );
        if (theme.gripeOnly && sentiment === "negative") sentiment = "neutral";
        if (theme.context && sentiment === "neutral") {
          const next = clauses[i + 1]?.plain ?? "";
          if (sentimentOf(plain, theme.requests) === "negative" || sentimentOf(next, theme.requests) === "negative")
            sentiment = "negative";
        }
        found.push({ sentiment, evidence: original });
      }
      if (theme.gripe)
        for (const m of plain.matchAll(theme.gripe)) {
          const lead = plain.slice(Math.max(0, m.index - 32), m.index);
          const denied =
            NEGATED.test(lead) ||
            NOT_A_FAILURE.test(around(plain, m.index, m.index + m[0].length, 3));
          found.push({
            sentiment: denied ? "positive" : "negative",
            evidence: original,
          });
        }
    }
    if (!found.length) continue;
    const chosen =
      found.find((f) => f.sentiment === "negative") ||
      found.find((f) => f.sentiment === "positive") ||
      found[0];
    out.push({
      key: theme.key,
      label: theme.label,
      sentiment:
        chosen.sentiment === "neutral" &&
        !theme.gripeOnly &&
        rating !== null &&
        rating <= 2
          ? "negative"
          : chosen.sentiment,
      evidence: chosen.evidence.slice(0, 600),
    });
  }
  return out;
}
