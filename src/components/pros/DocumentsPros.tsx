import type { ReactNode } from 'react';

/**
 * Documents d'engagement des établissements (fournis par Kévin le 29/11/2026) :
 * - « PassNavigay en une page » → Conditions de participation
 * - « Charte Safe Place PassNavigay »
 * Le texte est repris fidèlement ; trous comblés avec Kévin : préavis annuel 30 jours,
 * contact kevin.lion@passnavigay.com.
 *
 * ⚠️ Toute modification du texte = changer la VERSION ci-dessous (et la liste des versions
 * acceptées dans la fonction de base signer_documents_pro), pour que chaque signature
 * enregistrée corresponde exactement au texte signé.
 */
export const VERSION_CHARTE = 'charte-2026-11-29';
export const VERSION_CONDITIONS_PRO = 'conditions-2026-11-29';
export const CONTACT_PASSNAVIGAY = 'kevin.lion@passnavigay.com';

function Titre({ children }: { children: ReactNode }) {
  return <h3 className="text-[15px] font-bold mt-5 mb-2" style={{ color: 'inherit' }}>{children}</h3>;
}
function Liste({ items, ordonnee = false }: { items: ReactNode[]; ordonnee?: boolean }) {
  const Tag = ordonnee ? 'ol' : 'ul';
  return (
    <Tag className={`${ordonnee ? 'list-decimal' : 'list-disc'} pl-5 space-y-1.5`}>
      {items.map((it, i) => <li key={i}>{it}</li>)}
    </Tag>
  );
}

export function CharteContenu() {
  return (
    <div className="text-[13.5px] leading-relaxed">
      <h2 className="text-lg font-bold mb-1">Charte Safe Place PassNavigay</h2>
      <p className="italic opacity-80">À lire, comprendre, et signer si vous êtes d'accord. Rien de caché, rien en petits caractères.</p>

      <Titre>Pourquoi cette charte</Titre>
      <p>Pousser la porte d'un lieu qu'on ne connaît pas, c'est parfois se demander comment on va être accueilli. Pour beaucoup de personnes LGBTQIA+, cette question revient tout le temps.</p>
      <p className="mt-2">PassNavigay aide à y répondre. L'application référence des établissements du quotidien : coiffeurs, restaurants, boutiques, salles de sport, cabinets, hôtels. Pas seulement des lieux gays. La vraie vie de tous les jours.</p>
      <p className="mt-2">Cette charte est l'engagement que prend un établissement pour être, et rester, un lieu où chacun·e est accueilli·e sans arrière-pensée.</p>

      <Titre>1. Mon engagement d'accueil</Titre>
      <p className="mb-1.5">En signant, je m'engage, pour mon établissement, à :</p>
      <Liste items={[
        "accueillir de la même façon toute personne, quelle que soit son orientation sexuelle, son identité de genre ou son expression de genre ;",
        "ne pratiquer aucune discrimination, ni dans l'accueil, ni dans le service, ni dans les tarifs, ni dans l'accès au lieu ;",
        "ne tolérer dans mon établissement ni moqueries, ni propos ou comportements LGBTphobes, de la part de l'équipe comme de la clientèle ;",
        "utiliser le prénom et les pronoms que la personne m'indique, et respecter sa vie privée ;",
        "faire connaître cette charte à toute mon équipe, y compris les nouvelles personnes qui arrivent ;",
        "réagir avec sérieux si un incident se produit : écouter la personne, agir, et ne pas le minimiser.",
      ]} />

      <Titre>2. Mon engagement d'honnêteté</Titre>
      <p className="mb-1.5">Je m'engage à :</p>
      <Liste items={[
        "fournir des informations exactes sur mon établissement (adresse, horaires, services) et à les tenir à jour ;",
        "ne pas rédiger ni faire rédiger de faux avis, pour moi ou contre un autre établissement ;",
        "ne pas faire pression sur les personnes qui laissent un avis, ni les en dissuader.",
      ]} />

      <Titre>3. Ce que fait PassNavigay</Titre>
      <p className="mb-1.5">PassNavigay s'engage à :</p>
      <Liste items={[
        "présenter mon établissement de manière honnête, avec les informations que j'ai fournies ;",
        "permettre aux membres de donner leur avis avec deux notes séparées : une note de qualité (étoiles) et une note de sécurité ressentie (bouclier) ;",
        "me laisser un droit de réponse public à chaque avis ;",
        "ne jamais vendre ma note : une offre payante n'améliore pas mes notes et ne fait pas disparaître un avis ;",
        "me contacter avant toute décision concernant ma fiche, sauf situation grave ;",
        "rester joignable et répondre à mes questions.",
      ]} />

      <Titre>4. Ce que cette charte n'est pas</Titre>
      <p className="mb-1.5">Soyons clairs, parce que la confiance se construit sur la clarté :</p>
      <Liste items={[
        "Ce n'est pas une certification ni un label officiel. C'est un engagement volontaire.",
        "PassNavigay ne peut pas tout vérifier lui-même. La charte, puis les avis des membres, permettent de faire vivre la confiance dans le temps.",
        "Un établissement « non vérifié » n'est pas un établissement suspect. C'est un établissement dont l'engagement n'a pas encore été confirmé par la charte et les avis.",
        "Signer ne garantit pas un avis parfait. Les notes reflètent l'expérience réelle des personnes.",
      ]} />

      <Titre>5. Avis, notes et droit de réponse</Titre>
      <Liste items={[
        "Les avis sont déposés par des membres de PassNavigay, sous leur propre responsabilité.",
        "Je peux répondre publiquement à chaque avis, de façon respectueuse.",
        "Un avis peut être signalé s'il est injurieux, faux ou hors sujet. Il est alors examiné ; il n'est pas supprimé simplement parce qu'il est critique.",
        "Une note de sécurité durablement basse, ou plusieurs signalements sérieux, déclenchent la procédure du point 6.",
      ]} />

      <Titre>6. Si un problème est signalé</Titre>
      <p className="mb-1.5">Si une personne signale une discrimination ou un comportement contraire à la charte :</p>
      <Liste ordonnee items={[
        "PassNavigay me contacte et m'explique ce qui est signalé.",
        "J'ai la possibilité de répondre et d'apporter ma version des faits.",
        "Nous cherchons une solution ensemble : échange avec l'équipe, rappel de la charte, correction.",
        "Si le problème est confirmé ou se répète, PassNavigay peut mentionner l'engagement comme non respecté, suspendre ou retirer ma fiche de la liste des établissements engagés.",
      ]} />
      <p className="mt-2">En cas de situation grave (propos ou actes discriminatoires avérés), PassNavigay peut suspendre ma fiche sans délai, puis m'en informer.</p>

      <Titre>7. Gratuité de l'engagement</Titre>
      <p>Signer la charte et figurer dans l'annuaire est gratuit. Les options payantes (visibilité renforcée, galerie, événements, promotions) sont facultatives. Elles n'ont aucun effet sur ma note, sur le traitement des signalements, ni sur l'obligation de respecter cette charte.</p>

      <Titre>8. Mes données</Titre>
      <p>PassNavigay utilise les informations que je fournis pour afficher ma fiche et me contacter. Je peux les consulter, les corriger ou demander leur suppression à tout moment en écrivant à l'adresse indiquée ci-dessous.</p>

      <Titre>9. Durée et retrait</Titre>
      <p>Cette charte est valable tant que mon établissement figure parmi les établissements engagés. Je peux me retirer à tout moment, sur simple demande, sans justification et sans frais. PassNavigay peut aussi mettre fin à l'engagement dans les conditions du point 6.</p>

      <p className="mt-5 text-[12.5px] opacity-80">Contact PassNavigay : {CONTACT_PASSNAVIGAY} · passnavigay.com</p>
    </div>
  );
}

export function ConditionsContenu() {
  const ligne = (a: string, b: string, c: string) => (
    <tr className="border-t border-current/15" style={{ borderColor: 'rgba(128,128,144,0.25)' }}>
      <td className="py-1.5 pr-2 font-medium">{a}</td><td className="py-1.5 pr-2">{b}</td><td className="py-1.5">{c}</td>
    </tr>
  );
  return (
    <div className="text-[13.5px] leading-relaxed">
      <h2 className="text-lg font-bold mb-1">PassNavigay : présentation pour les établissements</h2>
      <p>PassNavigay est une application, lancée à Montpellier, qui permet aux personnes LGBTQIA+ de découvrir de nouveaux lieux l'esprit léger, sans craindre d'y être mal reçues. Vous gardez la maîtrise de la manière dont votre établissement est présenté : textes, bannière, informations pratiques, réponses aux avis. S'il est déjà référencé, vous réclamez sa fiche ; sinon, vous l'ajoutez. Tout se gère depuis passnavigay.com/pros. Voici les conditions de participation.</p>

      <Titre>Ce que vous y gagnez</Titre>
      <Liste items={[
        "Votre établissement est présenté tel que vous le décrivez, avec vos mots et votre bannière, auprès de personnes qui cherchent précisément un lieu LGBT friendly.",
        "Les informations pratiques (adresse, horaires, services) sont exactes, car c'est vous qui les tenez à jour, sans délai ni intermédiaire.",
        "Vous disposez d'un droit de réponse public sur chaque avis laissé par les membres.",
        "Une clientèle qui a trouvé un lieu LGBT friendly où elle se sent bien reçue revient, en parle autour d'elle et recommande les lieux qui lui ressemblent.",
        "Le Pass Pro va plus loin : événements, promotions et visibilité renforcée donnent aux personnes qui vous ont repéré·es une raison de venir, puis de revenir.",
      ]} />

      <Titre>Deux formules</Titre>
      <div className="overflow-x-auto">
        <table className="w-full text-[12.5px] text-left">
          <thead><tr><th className="py-1.5 pr-2" /><th className="py-1.5 pr-2">Free Pass</th><th className="py-1.5">Pass Pro</th></tr></thead>
          <tbody>
            {ligne('Tarif', 'Gratuit', '69 € par mois, sans engagement, ou 690 € par an (deux mois offerts), prix TTC')}
            {ligne('Fiche dans l\'annuaire et bannière personnalisée', 'Incluses', 'Incluses')}
            {ligne('Avis des membres et droit de réponse', 'Inclus', 'Inclus')}
            {ligne('Statut « engagé par la charte »', 'Inclus', 'Inclus')}
            {ligne('Galerie photos, événements, promotions', 'Non inclus', 'Inclus')}
            {ligne('Visibilité renforcée et support prioritaire', 'Non inclus', 'Inclus')}
          </tbody>
        </table>
      </div>

      <Titre>Vos engagements (dans les deux formules)</Titre>
      <Liste ordonnee items={[
        "Signer la charte : accueillir chaque personne de la même manière, agir en cas de manquement et en informer votre équipe.",
        "Insérer sur votre site Internet un lien vers votre fiche PassNavigay ; à défaut de site, sur votre page principale de réseau social.",
        "Apposer le sticker sur votre vitrine ou à l'entrée, de façon visible avant d'entrer ; à défaut, à la caisse, au comptoir ou à l'accueil.",
      ]} />
      <p className="mt-2">Vous vous engagez par ailleurs à renseigner des informations exactes, à ne publier ni faire publier de faux avis, et à répondre aux demandes de PassNavigay en cas de signalement. Vous restez propriétaire de vos textes, photos et logos, et vous autorisez PassNavigay à les afficher sur le site, l'application et ses réseaux sociaux pour présenter votre fiche. Vous êtes responsable de ce que vous publiez.</p>

      <Titre>Nos engagements</Titre>
      <Liste items={[
        "Présenter votre établissement fidèlement, à partir des informations que vous renseignez.",
        "Permettre aux membres d'évaluer séparément la qualité et le sentiment de sécurité.",
        "En cas de signalement, vous informer avant toute décision (sauf situation grave) et vous permettre de répondre ; un manquement avéré ou répété peut conduire au retrait de votre fiche de la liste des établissements engagés.",
        "Ne jamais modifier une note en contrepartie d'un paiement, ni supprimer un avis au seul motif qu'il est critique (un avis injurieux, faux ou illicite peut être retiré).",
      ]} />

      <Titre>Portée de l'engagement</Titre>
      <p>Le mot « Approved » figurant sur le sticker signifie que l'établissement a signé la charte. Il ne constitue ni un label officiel ni le résultat d'un contrôle. Le Pass Pro ne garantit ni un nombre de client·es, ni un chiffre d'affaires. PassNavigay peut mentionner votre nom comme établissement engagé par la charte, mais ne vous cite dans aucune communication commerciale sans votre accord écrit. PassNavigay est un service d'information, dont la responsabilité est limitée dans les conditions prévues au contrat.</p>

      <Titre>Conditions de sortie</Titre>
      <Liste items={[
        "Pass Pro mensuel : sans engagement. L'arrêt est possible à tout moment et prend effet à la fin du mois en cours ; le mois déjà payé n'est pas remboursé. L'établissement repasse alors en Free Pass et peut reprendre le Pass Pro lorsqu'il le souhaite.",
        "Pass Pro annuel : engagement de 12 mois, sans remboursement, reconduit tacitement sauf résiliation notifiée au moins 30 jours avant l'échéance.",
        "Lien et sticker : ils peuvent être retirés à tout moment, notamment si vous estimez que votre sécurité ou celle de votre équipe est en jeu. Le statut « engagé par la charte » peut alors être retiré ; vous pouvez aussi demander le retrait de votre fiche, sans frais.",
      ]} />

      <p className="mt-5 text-[12.5px] opacity-80">Pour toute question : Kevin Lion · {CONTACT_PASSNAVIGAY} · passnavigay.com</p>
    </div>
  );
}
