const fs = require('fs');
const pdf = require('pdf-parse');

const REGEX_PATTERNS = {
    beneficiario: /Beneficiário:\s*\n\s*([^\n\r]+)/,
    razaoSocialCnpjVencimento: /Razão Social:\s*\n\s*(.*?)\s+([\d.\/-]+)\s+(\d{2}\/\d{2}\/\d{4})/,
    valorPagamento: /\(=\)\s*Valor do pagamento \(R\$\):\s*[^\n]*?\s*[\d.\/-]+\s*([\d.,]+)/,
    dataPagamento: /Data de pagamento:\s*\n\s*(\d{2}\/\d{2}\/\d{4})/,
    autenticacaoMecanica: /Pagamento realizado em espécie:\s*([A-Za-z0-9]+)/
};

const DEFAULT_PDF_PATH = './Comprovantes Itau 25-08-04.pdf';

/**
 * Parses command line arguments
 * @returns {Object} Object containing inputFile and outputFile paths
 */
function parseArguments() {
    const args = process.argv.slice(2);
    
    if (args.length < 2) {
        console.error('Uso: node extrator.js <arquivo-entrada.pdf> <arquivo-saida.json>');
        console.error('Exemplo: node extrator.js comprovante.pdf resultado.json');
        process.exit(1);
    }

    return {
        inputFile: args[0],
        outputFile: args[1]
    };
}

/**
 * Extracts payment data from text using regex patterns
 * @param {string} text - The text content to extract data from
 * @returns {Object} An object containing extracted payment data
 */
function extractDataFromText(text) {
    if (!text || typeof text !== 'string') {
        return {};
    }

    const extractedData = {}; 

    const beneficiarioMatch = text.match(REGEX_PATTERNS.beneficiario);
    if (beneficiarioMatch) {
        extractedData.beneficiario = beneficiarioMatch[1].trim();
    }

    const razaoSocialCnpjVencimentoMatch = text.match(REGEX_PATTERNS.razaoSocialCnpjVencimento);
    if (razaoSocialCnpjVencimentoMatch) {
        extractedData.razaoSocial = razaoSocialCnpjVencimentoMatch[1].trim();
        extractedData.cnpjBeneficiario = razaoSocialCnpjVencimentoMatch[2].trim();
        extractedData.vencimento = razaoSocialCnpjVencimentoMatch[3].trim();
    }

    const valorPagamentoMatch = text.match(REGEX_PATTERNS.valorPagamento);
    if (valorPagamentoMatch) {
        extractedData.valorPagamento = valorPagamentoMatch[1].trim();
    }

    const dataPagamentoMatch = text.match(REGEX_PATTERNS.dataPagamento);
    if (dataPagamentoMatch) {
        extractedData.dataPagamento = dataPagamentoMatch[1].trim();
    }

    const autenticacaoMecanicaMatch = text.match(REGEX_PATTERNS.autenticacaoMecanica);
    if (autenticacaoMecanicaMatch) {
        extractedData.autenticacaoMecanica = autenticacaoMecanicaMatch[1].trim();
    }

    return extractedData;
}

/**
 * Extracts text content from a PDF page
 * @param {Object} pageData - The PDF page data object
 * @returns {Promise<string>} The extracted text content
 */
async function extractTextFromPage(pageData) {
    try {
        const renderOptions = {
            normalizeWhitespace: false,
            disableCombineTextItems: false
        };
        
        const textContent = await pageData.getTextContent(renderOptions);
        let lastY = null;
        let text = '';
        
        for (const item of textContent.items) {
            if (lastY === item.transform[5] || !lastY) {
                text += item.str;
            } else {
                text += '\n' + item.str;
            }
            lastY = item.transform[5];
        }
        
        return text;
    } catch (error) {
        console.error('Error extracting text from page:', error);
        return '';
    }
}

/**
 * Processes a PDF file and extracts payment data from all pages
 * @param {string} [filePath=DEFAULT_PDF_PATH] - The path to the PDF file
 * @returns {Promise<Array>} An array of extracted payment data objects
 * @throws {Error} When file is not found or processing fails
 */
async function processPDF(filePath = DEFAULT_PDF_PATH) {
    if (!filePath || typeof filePath !== 'string') {
        throw new Error('Invalid file path provided');
    }

    try {
        if (!fs.existsSync(filePath)) {
            throw new Error(`File not found: ${filePath}`);
        }

        const dataBuffer = fs.readFileSync(filePath);
        const allPagesText = [];

        const options = {
            pagerender: async (pageData) => {
                const pageText = await extractTextFromPage(pageData);
                if (pageText) {
                    allPagesText.push(pageText);
                }
            }
        };

        await pdf(dataBuffer, options);

        const extractedResults = [];
        for (const pageText of allPagesText) {
            const extractedData = extractDataFromText(pageText);
            if (Object.keys(extractedData).length > 0) {
                extractedResults.push(extractedData);
            }
        }

        return extractedResults;
        
    } catch (error) {
        console.error('Error processing PDF:', error.message);
        throw error;
    }
}

/**
 * Writes data to JSON file
 * @param {string} filePath - The output file path
 * @param {Object} data - The data to write
 */
function writeJSONFile(filePath, data) {
    try {
        const jsonString = JSON.stringify(data, null, 2);
        fs.writeFileSync(filePath, jsonString, 'utf8');
        console.log(`Arquivo JSON salvo com sucesso: ${filePath}`);
    } catch (error) {
        throw new Error(`Erro ao salvar arquivo JSON: ${error.message}`);
    }
}

/**
 * Main function to execute the PDF processing
 */
async function main() {
    try {
        const { inputFile, outputFile } = parseArguments();
        
        console.log(`Processando PDF: ${inputFile}`);
        const results = await processPDF(inputFile);
        
        console.log(`Dados extraídos: ${results.length} página(s) processada(s)`);
        writeJSONFile(outputFile, results);
        
    } catch (error) {
        console.error('Falha ao processar PDF:', error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}