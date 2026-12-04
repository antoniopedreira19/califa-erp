/**
 * Template do contrato de prestação de serviços PJ da California.
 * Baseado no modelo oficial 2025 (PDF fornecido pela Kika).
 *
 * Layout fiel ao modelo: logo circular + wordmark CALIFORNIA no topo,
 * 14 cláusulas com sub-cláusulas, data em Salvador-BA, assinaturas
 * e testemunhas, footer em 3 linhas com endereço e numeração.
 */

import * as React from "react";
import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
} from "@react-pdf/renderer";
import type { DadosContratoPJ } from "@/lib/rh/gerar-contrato-pj";

const CALIFORNIA_RAZAO = "CALIFORNIA FILMES E PUBLICIDADE LTDA.";
const CALIFORNIA_CNPJ = "19.437.976/0001-54";
const CALIFORNIA_SEDE =
  "Av. da França 000393, #EDF HUB SALVADOR SET - COMÉRCIO - Salvador - CEP:40010-000 - BA";

const styles = StyleSheet.create({
  page: {
    paddingTop: 100,
    paddingBottom: 90,
    paddingHorizontal: 60,
    fontFamily: "Helvetica",
    fontSize: 10,
    lineHeight: 1.45,
    color: "#282828",
  },
  header: {
    position: "absolute",
    top: 28,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  headerLogoImg: {
    width: 150,
    height: 42,
    objectFit: "contain",
  },
  titulo: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    marginBottom: 18,
    textDecoration: "underline",
  },
  paragrafo: {
    marginBottom: 10,
    textAlign: "justify",
  },
  clausulaTitulo: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    marginTop: 14,
    marginBottom: 8,
  },
  subclausula: {
    marginBottom: 8,
    textAlign: "justify",
  },
  bold: {
    fontFamily: "Helvetica-Bold",
  },
  dataAssinatura: {
    marginTop: 22,
    marginBottom: 32,
    textAlign: "center",
  },
  assinaturaLinha: {
    marginTop: 24,
    borderTopWidth: 1,
    borderTopColor: "#282828",
    paddingTop: 4,
    width: "70%",
    marginLeft: "15%",
    textAlign: "center",
  },
  testemunhasWrap: {
    marginTop: 36,
  },
  testemunhasTitulo: {
    fontFamily: "Helvetica-Bold",
    marginBottom: 10,
  },
  testemunhasRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 32,
  },
  testemunhaCol: {
    width: "46%",
    borderTopWidth: 1,
    borderTopColor: "#282828",
    paddingTop: 4,
  },
  footer: {
    position: "absolute",
    bottom: 26,
    left: 60,
    right: 60,
    fontSize: 7.5,
    color: "#888",
    lineHeight: 1.3,
  },
  footerLine: {
    textAlign: "left",
  },
  pageNumber: {
    position: "absolute",
    bottom: 58,
    right: 60,
    fontSize: 8,
    color: "#555",
  },
});

function Header({ logoBuffer }: { logoBuffer: Buffer }) {
  return (
    <View style={styles.header} fixed>
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <Image style={styles.headerLogoImg} src={logoBuffer} />
    </View>
  );
}

function Footer() {
  return (
    <>
      <Text
        style={styles.pageNumber}
        render={({ pageNumber, totalPages }) => (
          <>
            Página <Text style={styles.bold}>{pageNumber}</Text> de{" "}
            <Text style={styles.bold}>{totalPages}</Text>
          </>
        )}
        fixed
      />
      <View style={styles.footer} fixed>
        <Text style={styles.footerLine}>RUA VALE CABRAL, 43, PITUBA - SALVADOR · BA</Text>
        <Text style={styles.footerLine}>CEP 41810-020</Text>
        <Text style={styles.footerLine}>+55 71 3035.8675  |  CONTATO@AGENCIACALIFORNIA.COM.BR</Text>
      </View>
    </>
  );
}

export function ContratoPJDocument({
  dados,
  logoBuffer,
}: {
  dados: DadosContratoPJ;
  logoBuffer: Buffer;
}) {
  const hoje = new Date();
  const meses = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ];
  const dataAssinatura = `São Paulo – SP (Salvador – BA), ${hoje.getDate()} de ${meses[hoje.getMonth()]} de ${hoje.getFullYear()}.`;

  return (
    <Document
      title={`Contrato PJ — ${dados.nome}`}
      author="California Filmes"
    >
      <Page size="A4" style={styles.page}>
        <Header logoBuffer={logoBuffer} />

        <Text style={styles.titulo}>CONTRATO DE PRESTAÇÃO DE SERVIÇOS</Text>

        <Text style={styles.paragrafo}>
          <Text style={styles.bold}>{CALIFORNIA_RAZAO}</Text>, inscrita no
          CNPJ/MF sob o nº {CALIFORNIA_CNPJ}, com sede à {CALIFORNIA_SEDE},
          doravante denominada simplesmente{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>;
        </Text>

        <Text style={styles.paragrafo}>
          <Text style={styles.bold}>{dados.nome.toUpperCase()}</Text>,
          brasileiro(a), portador(a) de RG nº {dados.rg}, inscrito(a) no CPF
          sob o nº {dados.cpf}, residente e domiciliado(a) na{" "}
          {dados.endereco}, neste ato como representante da{" "}
          <Text style={styles.bold}>{dados.razao_social}</Text>,{" "}
          {dados.natureza_pj_texto} {dados.cnpj}, doravante denominado(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text>;
        </Text>

        <Text style={styles.paragrafo}>
          <Text style={styles.bold}>CONTRATANTE</Text> e{" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text>, adiante referidos
          como partes contratantes, reconhecem a validade e a eficácia deste
          Termo de Prestação de Serviços como sendo a expressão exata e
          convergente das suas vontades, obrigando-se reciprocamente ao
          cumprimento das condições nele assumidas, nos termos que se seguem:
        </Text>

        <Text style={styles.clausulaTitulo}>PREÂMBULO</Text>
        <Text style={styles.paragrafo}>
          <Text style={styles.bold}>Considerando que:</Text> a CONTRATANTE é
          constituída e exerce atividades empresariais relacionadas à
          publicidade, produção cinematográfica, vídeos e conteúdos
          audiovisuais, produção fotográfica e produção musical, além de atuar
          nos segmentos de produção de festas, eventos e espetáculos de dança,
          e desenvolve projetos especiais de comunicação, publicidade e
          propagando com terceiros contratantes.
        </Text>

        <Text style={styles.clausulaTitulo}>1. OBJETO</Text>
        <Text style={styles.subclausula}>
          1.1. O(A) CONTRATADO(A) compromete-se, por este instrumento
          particular, a executar os serviços relacionados de{" "}
          <Text style={styles.bold}>{dados.cargo}</Text>, por meio de seus
          prepostos ou empregados, com total autonomia e insubordinação,
          conforme o projeto tratado diretamente entre as partes.
        </Text>

        <Text style={styles.clausulaTitulo}>2. FUNÇÃO EXERCIDA</Text>
        <Text style={styles.subclausula}>
          2.1. O(A) CONTRATADO(A) prestará serviços como colaboradora
          autônoma, desempenhando tarefas em consonância com a sua atividade;
        </Text>
        <Text style={styles.subclausula}>
          2.2. O(A) CONTRATADO(A) compromete-se a desenvolver suas atribuições
          de forma autônoma, sempre priorizando a destreza no desempenho das
          atividades, bem como respeitando o regimento interno da{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, o qual, desde já,
          assume conhecer.
        </Text>
        <Text style={styles.subclausula}>
          2.3. Fica acordada a total inexistência de vínculo trabalhista entre
          as partes contratantes, excluindo as obrigações previdenciárias e
          encargos sociais, não havendo entre eles qualquer tipo de relação de
          subordinação.
        </Text>

        <Text style={styles.clausulaTitulo}>3. DO VALOR</Text>
        <Text style={styles.subclausula}>
          3.1. A <Text style={styles.bold}>CONTRATANTE</Text> pagará em favor
          do(a) <Text style={styles.bold}>CONTRATADO(A)</Text> o valor bruto
          mensal de{" "}
          <Text style={styles.bold}>{dados.salario_formatado}</Text> (
          {dados.salario_extenso}), pelas funções exercidas descritas na
          cláusula acima.
        </Text>
        <Text style={styles.subclausula}>
          3.2. A <Text style={styles.bold}>CONTRATANTE</Text> efetuará
          pagamento da remuneração mensalmente, mediante transferência
          bancária para conta de titularidade do(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text>, Banco:{" "}
          {dados.banco_codigo}, Ag.: {dados.agencia}, CC: {dados.conta}.
        </Text>
        <Text style={styles.subclausula}>
          3.3. O(A) <Text style={styles.bold}>CONTRATADO(A)</Text> deverá
          emitir e apresentar à <Text style={styles.bold}>CONTRATANTE</Text>{" "}
          nota fiscal de serviços com uma antecedência mínima de 05 (cinco)
          dias úteis da data prevista na cláusula para pagamento;
        </Text>
        <Text style={styles.subclausula}>
          3.3.1. Na hipótese de atraso do(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text> em emitir e
          apresentar a nota fiscal, a data determinada para efetivação do
          pagamento será prorrogada em número de dias igual ao do atraso, sem
          qualquer ônus para a <Text style={styles.bold}>CONTRATANTE</Text>;
        </Text>
        <Text style={styles.subclausula}>
          3.4. O comprovante de transferência bancária valerá como prova do
          pagamento.
        </Text>

        <Text style={styles.clausulaTitulo}>4. VIGÊNCIA DO TERMO</Text>
        <Text style={styles.subclausula}>
          4.1. O(A) <Text style={styles.bold}>CONTRATADO(A)</Text> exercerá
          suas atividades no prazo de 1 (um) ano ou até a finalização do
          projeto específico, com prazo inicial contado a partir da data de
          assinatura do instrumento contratual;
        </Text>
        <Text style={styles.subclausula}>
          4.2. O presente contrato poderá ser renovado de forma tácita, caso
          mantenham-se as condições ora acordadas, ou por meio de mero aditivo
          contratual formalizado entre as partes com as eventuais alterações
          pactuadas.
        </Text>
        <Text style={styles.subclausula}>
          4.3. As <Text style={styles.bold}>Partes</Text> confirmam que a
          relação contratual teve seu início em{" "}
          <Text style={styles.bold}>{dados.data_admissao_formatada}</Text>.
        </Text>
        <Text style={styles.subclausula}>
          4.4. As cláusulas do presente contrato, sobretudo aquelas que tratam
          acerca de direitos da personalidade, confidencialidade, propriedade
          intelectual e não concorrência, gozam de ultra-atividade, produzindo
          efeitos mesmo após o seu encerramento, seja por decurso de prazo,
          resilição, rescisão ou resolução.
        </Text>
        <Text style={styles.subclausula}>
          4.5. Por meio deste Contrato, de forma irrevogável e irretratável,
          outorga a mais ampla, geral, rasa e irrestrita quitação de contratos
          anteriormente firmados entre as Partes, de todos os atos praticados
          e de todas as obrigações decorrentes da relação existente entre as
          partes, sejam cíveis ou trabalhistas, para nada mais reclamar ou
          exigir, a qualquer tempo e a qualquer título, em juízo ou fora dele.
        </Text>

        <Text style={styles.clausulaTitulo}>5. OBRIGAÇÕES DA CONTRATANTE</Text>
        <Text style={styles.subclausula}>
          5.1. A <Text style={styles.bold}>CONTRATANTE</Text> compromete-se a
          efetuar pagamento da remuneração descrita na cláusula terceira;
        </Text>
        <Text style={styles.subclausula}>
          5.2. Fornecer ao(à){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text> as orientações e os
          materiais indispensáveis ao exercício da contratação.
        </Text>

        <Text style={styles.clausulaTitulo}>
          6. OBRIGAÇÕES DO(A) CONTRATADO(A)
        </Text>
        <Text style={styles.subclausula}>
          6.1. Cumprir o estipulado nos termos do presente instrumento
          contratual;
        </Text>
        <Text style={styles.subclausula}>
          6.2. Observar as instruções da{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, acerca dos termos do
          serviço prestado;
        </Text>
        <Text style={styles.subclausula}>
          6.3. O(A) <Text style={styles.bold}>CONTRATADO</Text>(A) pode fazer
          substituir-se na execução das atividades do presente contrato,
          ficando de logo ajustado que a eventual substituição do referido
          profissional indicado, ficará sujeita à prévia concordância, por
          escrito, da <Text style={styles.bold}>CONTRATANTE</Text>;
        </Text>
        <Text style={styles.subclausula}>
          6.4. Responsabilizar-se por todos os tributos, encargos e
          contribuições municipais, estaduais e federais, decorrentes das suas
          atividades e da prestação dos serviços ora contratados;
        </Text>
        <Text style={styles.subclausula}>
          6.5. Prestar informações à{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, sempre que esta lhe
          solicitar, informando sobre a execução de seus serviços e demais
          detalhes solicitados;
        </Text>

        <Text style={styles.clausulaTitulo}>
          7. PROPRIEDADE INTELECTUAL DECORRENTE DE CRIAÇÕES
        </Text>
        <Text style={styles.subclausula}>
          7.1. O(A) <Text style={styles.bold}>CONTRATADO(A)</Text> cede à{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, neste ato, todos os
          direitos de propriedade intelectual e de natureza patrimonial
          referentes às ideias e criações produzidas em decorrência deste
          contrato, assim como referentes aos estudos, resultados de análises
          e planos criados e/ou produzidos pelo(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text>, seus empregados,
          representantes, administradores, sócios e/ou subcontratados, na
          íntegra ou com modificações (&ldquo;criações&rdquo;), passando a{" "}
          <Text style={styles.bold}>CONTRATANTE</Text> a ser a única e
          exclusiva proprietária das criações e dos direitos de propriedade
          intelectual delas decorrentes, em caráter definitivo, irrevogável e
          irretratável, sem quaisquer ressalvas ou limitações de tempo ou
          lugar, e sem quaisquer ônus adicionais para a{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, devendo o(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text> obter dos próprios
          empregados a cessão desses direitos exclusivamente à{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, sob pena de arcar com
          os eventuais custos decorrentes de quaisquer reclamação seja ela
          judicial ou não;
        </Text>
        <Text style={styles.subclausula}>
          7.1.1. O(A) <Text style={styles.bold}>CONTRATADO(A)</Text> se
          obriga, caso o <Text style={styles.bold}>CONTRATANTE</Text>{" "}
          solicite, formalizar em instrumento competente a especificação dos
          direitos de propriedade intelectual e de natureza patrimonial
          referentes às ideias e criações produzidas em decorrência deste
          contrato, nos termos e condições da cláusula 7.1.
        </Text>
        <Text style={styles.subclausula}>
          7.2. O(A) <Text style={styles.bold}>CONTRATADO(A)</Text>{" "}
          compromete-se a observar com absoluto rigor o requisito legal da
          originalidade, sendo exclusiva e diretamente responsável por
          qualquer caracterização de plágio, contrafação ou, genericamente,
          violação de direito de autor ou dos que lhe são conexos de
          titularidade de terceiros;
        </Text>
        <Text style={styles.subclausula}>
          7.3. As criações poderão ser utilizadas, reproduzidas, incorporadas,
          copiadas, alteradas ou divulgadas em parte ou integralmente pela{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, ou por solicitação
          desta, a qualquer tempo, bem como as Criações poderão ser utilizadas
          pela <Text style={styles.bold}>CONTRATANTE</Text> como marca, sinal
          ou expressão de propaganda para identificação, promoção e divulgação
          de quaisquer produtos ou serviços, ao exclusivo critério da{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, sendo que as Criações
          ora cedidas não se restringem a qualquer forma de utilização,
          incluindo, sem exclusão de outros, a reprodução, por meio de toda e
          qualquer forma e divulgação em qualquer mídia, existente ou que
          venha a existir, para qualquer fim, comercial ou não;
        </Text>
        <Text style={styles.subclausula}>
          7.4. O(A) <Text style={styles.bold}>CONTRATADO(A)</Text> deverá
          responder por eventuais ações ou reclamações promovidas por
          terceiros, relativamente às suas obrigações descritas nesta
          cláusula, eximindo a <Text style={styles.bold}>CONTRATANTE</Text> de
          qualquer responsabilidade sob tais fatos e, arcando, inclusive, com
          qualquer prejuízo ou custo da{" "}
          <Text style={styles.bold}>CONTRATANTE</Text> decorrente das
          mencionadas ações ou reclamações;
        </Text>

        <Text style={styles.clausulaTitulo}>8. CONFIDENCIALIDADE E SIGILO</Text>
        <Text style={styles.subclausula}>
          8.1. Se, durante a vigência deste contrato, o(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text> vier a tomar
          conhecimento e/ou receber informações concernentes a segredo
          comercial e ideias patenteáveis ou não, bem como quaisquer outras
          informações de natureza confidencial tituladas pela{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, o(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text> obriga-se por si, por
          seus administradores, prepostos, empregados e/ou quaisquer outras
          pessoas sob sua responsabilidade (direta ou indireta), que vierem a
          ter acesso a tais informações, a mantê-las em absoluto sigilo,
          sendo-lhe vedada, durante a vigência deste termo e nos 05 (cinco)
          anos imediatamente subsequentes à sua extinção, revelar essas
          informações a terceiros, em qualquer hipótese, a menos que
          expressamente autorizada pela{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>;
        </Text>
        <Text style={styles.subclausula}>
          8.2. As partes declaram que manterão em sigilo todos os aspectos da
          contratação, estratégias e políticas da{" "}
          <Text style={styles.bold}>CONTRATANTE</Text> e do(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text>, de forma a preservar
          os interesses comuns ou não, independentemente da duração do
          contrato e ainda pelo prazo de 05 (cinco) anos após o seu
          encerramento, independente da motivação. Devem as partes e, exceto
          se expressamente autorizado pela parte contrária, sob as penas da
          reparação civil e criminal devidas:
        </Text>
        <Text style={styles.subclausula}>
          8.2.1. Guardar e manter confidencialidade de todas as cópias,
          reproduções, sumários, análises ou comunicados referentes ao
          trabalho que lhe sejam repassados.
        </Text>
        <Text style={styles.subclausula}>
          8.2.2. Abster-se da prática de qualquer ato que, direta ou
          indiretamente, caracterize o uso abusivo ou privilegiado das
          informações recebidas.
        </Text>
        <Text style={styles.subclausula}>
          8.2.3. Não divulgar, nem fornecer a terceiros dados ou informações,
          verbal ou escrita, referentes aos serviços realizados no curso do
          contrato ou referentes aos bens, propriedades, direitos e
          obrigações, relação de credenciados e seus dados pessoais
          (incluindo e-mail e telefone), negócios e operações realizadas
          pelas partes, a que venha a ter, por qualquer razão, acesso.
        </Text>
        <Text style={styles.subclausula}>
          8.2.4. Não divulgar nos canais digitais e mídias eletrônicas
          (exemplo não restritivo: YouTube, Instagram, Facebook, TikTok,
          What&apos;sApp) qualquer informação ou orientação, verbal ou
          escrita, e dos termos deste Termo.
        </Text>
        <Text style={styles.subclausula}>
          8.3. As partes se obrigam, por si e por seus prepostos,
          colaboradores, consultores ou contratados, a manter a mais estrita
          confidencialidade a respeito das informações que vier a obter a
          respeito da outra e/ou de seus clientes em função deste
          Instrumento, mesmo após o seu término e independentemente da forma
          ou razão que tenha originado o encerramento da relação entre a{" "}
          <Text style={styles.bold}>CONTRATANTE</Text> e o(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text>.
        </Text>

        <Text style={styles.clausulaTitulo}>
          9. NÃO ALICIAMENTO E CONCORRÊNCIA DESLEAL
        </Text>
        <Text style={styles.subclausula}>
          9.1. O(A) <Text style={styles.bold}>CONTRATADO(A)</Text> se
          compromete, durante e após a relação contratual com a{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, não recrutar ou
          solicitar a contratação (onerosa ou não onerosa) de colaboradores
          (funcionários, empregados, parceiros ou prestadores de serviço)
          vinculados à empresa, bem como ex-colaboradores (funcionários,
          empregados, parceiros ou prestadores de serviço) que estejam no
          período de quarentena de 12 (doze) meses após o encerramento da
          relação, sem a expressa comunicação e autorização da{" "}
          <Text style={styles.bold}>CONTRATANTE</Text>, sob pena de multa no
          valor de R$ 10.000,00 (dez mil reais).
        </Text>
        <Text style={styles.subclausula}>
          9.1.1. Ao ser identificado ato que gere a incidência de aliciamento
          e/ou concorrência desleal, através de anúncio ou por veiculação em
          qualquer canal digital ou mídia eletrônica, deverá o(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text> cessar de imediato,
          sob pena da aplicação de multa diária no valor de R$ 1.000,00 (mil
          reais).
        </Text>
        <Text style={styles.subclausula}>
          9.1.2. Considerando o acordado entre as partes, e sendo comprovado
          o descumprimento deste Contrato, o(a){" "}
          <Text style={styles.bold}>CONTRATADO(A)</Text> também poderá ser
          punido pelo crime de concorrência desleal, punido de acordo com o
          disposto no artigo 196 do Código Penal, com pena de detenção, de
          três a um ano, ou multa, sem prejuízo de indenização por perdas e
          danos causados, mesmo após a validade no deste Contrato de
          Prestação de Serviços.
        </Text>

        <Text style={styles.clausulaTitulo}>
          10. AUTORIZAÇÃO DO USO DE IMAGEM
        </Text>
        <Text style={styles.subclausula}>
          10.1. Através deste instrumento e em conformidade com a Lei 9.610
          de 19/02/1998 e com o art. 5º incisos X e XXVIII da Constituição
          Federal, o(a) <Text style={styles.bold}>CONTRATADO(A)</Text> cede e
          autoriza de forma gratuita, em qualquer tempo, enquanto entender
          útil e/ou necessário, a{" "}
          <Text style={styles.bold}>CONTRATANTE</Text> a utilizar sua imagem
          e voz, juntos ou separados, em todo o território nacional ou
          internacional, a título gratuito, abrangendo inclusive a licença a
          terceiros, de forma direta ou indireta, e a inserção em materiais
          para toda e qualquer finalidade, seja para uso comercial, de
          publicidade, jornalístico, editorial, didático e outros que existam
          ou venham a existir no futuro, para veiculação/distribuição em toda
          e qualquer plataforma (internet, jornais, revistas, tv,
          publicidade, material interno, redes sociais, etc.) que a empresa
          julgue como relevante, por prazo indeterminado.
        </Text>

        <Text style={styles.clausulaTitulo}>11. RESOLUÇÃO DE CONFLITOS</Text>
        <Text style={styles.subclausula}>
          11.1. As partes contratantes se comprometem a buscar soluções para
          qualquer conflito relacionado a este Termo, de forma amigável, no
          prazo máximo de 30 (trinta) dias, contados do recebimento de
          Notificação sobre a ocorrência do evento que gerou o conflito;
        </Text>
        <Text style={styles.subclausula}>
          11.2. Para tanto, as partes contratantes deverão agendar 01 (uma)
          reunião, por meio de um executivo nomeado por cada uma das partes
          para esse fim, com intuito de negociar uma solução para tal
          conflito;
        </Text>
        <Text style={styles.subclausula}>
          11.3. Os referidos representantes deverão ter plena legitimidade
          para celebrar qualquer acordo resultado dessa negociação;
        </Text>
        <Text style={styles.subclausula}>
          11.4. A reunião citada no item 11.2 será designada pelo
          Notificante, dentro do prazo máximo de 30 (trinta) dias, devendo o
          Notificado ficar ciente da data com, no mínimo, 10 (dez) dias de
          antecedência;
        </Text>
        <Text style={styles.subclausula}>
          11.5. Será elaborada ata da reunião, assinada em 02 (duas) vias de
          igual teor, com o fito de descrever toda a pauta discutida, bem
          como comprovar a presença das partes;
        </Text>

        <Text style={styles.clausulaTitulo}>12. RESCISÃO ANTECIPADA</Text>
        <Text style={styles.subclausula}>
          12.1. O presente Instrumento poderá ser rescindido a qualquer
          tempo, mediante notificação formal da parte contrária, desde que a
          Parte que deseje a resilição esteja adimplente com suas obrigações
          contratuais;
        </Text>

        <Text style={styles.clausulaTitulo}>13. PROTEÇÃO DE DADOS</Text>
        <Text style={styles.subclausula}>
          13.1 As Partes, por si, seus funcionários e contratados, obrigam-se
          a atuar no presente Contrato em conformidade com a legislação
          vigente sobre proteção de dados relativos a uma pessoa física
          (&ldquo;Titular&rdquo;) identificada ou identificável (&ldquo;Dados
          Pessoais&rdquo;) e as determinações de órgãos oficiais sobre a
          matéria, em especial a Lei n.º 13.709/2018 (&ldquo;Lei Geral de
          Proteção de Dados Pessoais&rdquo;), além das demais normas de
          proteção de Dados Pessoais de cada país onde houver qualquer tipo
          de tratamento de Dados Pessoais.
        </Text>
        <Text style={styles.subclausula}>
          13.2 As Partes tratarão os Dados Pessoais de forma confidencial e
          com o mesmo nível de segurança que tratam seus dados e informações
          de caráter confidencial, ainda que o Contrato seja resolvido
          independentemente dos motivos que deram causa ao seu término ou
          resolução.
        </Text>
        <Text style={styles.subclausula}>
          13.3 As Partes comprometem-se a atuar em conformidade com os
          controles de Segurança da Informação e com a legislação aplicável,
          para garantir a segurança e integridade dos Dados Pessoais.
        </Text>
        <Text style={styles.subclausula}>
          13.4 As Partes se comprometem a garantir o exercício dos direitos
          dos Titulares, em observância à legislação de proteção de Dados
          Pessoais.
        </Text>
        <Text style={styles.subclausula}>
          13.5 Este Contrato não transfere a propriedade ou controle dos
          Dados Pessoais entre as Partes.
        </Text>
        <Text style={styles.subclausula}>
          13.6 Na hipótese de uma Parte ser demandada judicial ou
          administrativamente em relação aos Dados Pessoais eventualmente
          tratados no âmbito deste Contrato, as Partes comprometem-se a
          auxiliar uma a outra no cumprimento de suas obrigações, de acordo
          com a Lei Geral de Proteção de Dados Pessoais e demais normas
          aplicáveis.
        </Text>

        <Text style={styles.clausulaTitulo}>14. FORO</Text>
        <Text style={styles.subclausula}>
          14.1. As partes elegem o foro Salvador - BA, para dirimir
          controvérsias concernentes ao presente Termo, em detrimento de
          qualquer outro, por mais privilegiado que seja.
        </Text>

        <Text style={styles.paragrafo}>
          Para todos os fins legais e probatórios, as Partes concordam e
          convencionam que a celebração deste Instrumento: (i) ocorrerá de
          forma digital, nos termos e para os fins da Medida Provisória
          2.200, de 24 de agosto de 2001, mediante a utilização de
          certificado digital; (ii) ainda que alguma das Partes venham a
          assinar digitalmente este Instrumento em local diverso, o local de
          celebração deste Instrumento é, para todos os fins, a cidade de
          Salvador, Estado da Bahia, conforme abaixo indicado; e (iii) será
          considerada a data de assinatura deste Instrumento, para todos os
          fins e efeitos, a data indicada abaixo, não obstante a data em que
          a última das assinaturas digitais for realizada. As Partes
          reconhecem, de forma irrevogável e irretratável, a autenticidade,
          validade e a plena eficácia da assinatura com ou sem certificado
          digital, para todos os fins de direito ou as Partes assinam o
          presente instrumento em 02 (duas) vias de igual teor e para um só
          efeito, juntamente com as 02 (duas) testemunhas abaixo
          identificadas e assinadas, rubricando-o em todas as folhas, para
          que produza seus jurídicos e legais efeitos.
        </Text>

        <Text style={styles.dataAssinatura}>{dataAssinatura}</Text>

        <View style={styles.assinaturaLinha}>
          <Text style={styles.bold}>{CALIFORNIA_RAZAO}</Text>
        </View>
        <View style={{ ...styles.assinaturaLinha, marginTop: 40 }}>
          <Text style={styles.bold}>{dados.razao_social}</Text>
          <Text>CONTRATADO</Text>
        </View>

        <View style={styles.testemunhasWrap}>
          <Text style={styles.testemunhasTitulo}>Testemunhas:</Text>
          <View style={styles.testemunhasRow}>
            <View style={styles.testemunhaCol}>
              <Text>Nome:</Text>
              <Text>CPF:</Text>
            </View>
            <View style={styles.testemunhaCol}>
              <Text>Nome:</Text>
              <Text>CPF:</Text>
            </View>
          </View>
        </View>

        <Footer />
      </Page>
    </Document>
  );
}
