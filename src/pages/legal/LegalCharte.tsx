import CadreDocumentPro from './LegalDocumentsPros';
import { CharteContenu, VERSION_CHARTE } from '../../components/pros/DocumentsPros';

export default function LegalCharte() {
  return <CadreDocumentPro version={VERSION_CHARTE}><CharteContenu /></CadreDocumentPro>;
}
