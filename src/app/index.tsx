import { Accelerometer } from "expo-sensors";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { useEffect, useRef, useState } from "react";
import { Alert, Text, TextInput, TouchableOpacity, View } from "react-native";
import { estilosFormulario as estilos } from "./Estilos/Estilos_formulario";

// ------------------------------------------------------------
// VALORES QUE PUEDES AJUSTAR
// ------------------------------------------------------------
const FUERZA_SACUDIDA = 1.8; // Si se activa solo, súbelo. Si cuesta activarlo, bájalo.
const TIEMPO_ENTRE_SACUDIDAS = 800; // Milisegundos. Evita que una sola sacudida cuente dos veces.
const TIEMPO_DOBLE_SACUDIDA = 2500; // Milisegundos. Tiempo máximo entre las dos sacudidas para reiniciar.
const TIEMPO_ENTRE_CAMPOS = 600; // Milisegundos antes de escuchar el siguiente campo.

// Nombres de los campos en el orden en que se van a dictar
// 0 = Nombre, 1 = Apellido paterno, 2 = Apellido materno, 3 = Teléfono, 4 = Correo
const NOMBRES_CAMPOS = [
  "Nombre",
  "Apellido paterno",
  "Apellido materno",
  "Teléfono",
  "Correo electrónico",
];
const TOTAL_CAMPOS = 5;

// ------------------------------------------------------------
// FUNCIONES PARA LIMPIAR LO QUE SE DICTÓ
// ------------------------------------------------------------

// Nombre y apellidos: pone la primera letra en mayúscula
function limpiarNombre(texto: string) {
  let limpio = texto.trim();
  let primeraLetra = limpio.charAt(0).toUpperCase();
  let resto = limpio.slice(1);
  return primeraLetra + resto;
}

// Teléfono: deja solo los números
function limpiarTelefono(texto: string) {
  return texto.replace(/\D/g, "");
}

// Correo: cambia las palabras dictadas por sus símbolos
// Ejemplo: "leidy arroba gmail punto com" -> "leidy@gmail.com"
function limpiarCorreo(texto: string) {
  let correo = texto.trim().toLowerCase();
  correo = correo.replace(/\s*arroba\s*/g, "@");
  correo = correo.replace(/\s*punto\s*/g, ".");
  correo = correo.replace(/\s*gui[oó]n bajo\s*/g, "_");
  correo = correo.replace(/\s*gui[oó]n\s*/g, "-");
  correo = correo.replace(/\s+/g, ""); // quita los espacios que sobren
  return correo;
}

// ------------------------------------------------------------
// PANTALLA DEL FORMULARIO
// ------------------------------------------------------------
export default function FormularioAcelerometro() {
  // Un estado para cada campo del formulario
  const [nombre, setNombre] = useState("");
  const [apellidoPaterno, setApellidoPaterno] = useState("");
  const [apellidoMaterno, setApellidoMaterno] = useState("");
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");

  // Estados para mostrar en pantalla qué está pasando
  const [campoActual, setCampoActual] = useState(0); // número del campo que toca dictar
  const [escuchando, setEscuchando] = useState(false); // true mientras el micrófono está encendido
  const [loQueVaEntendiendo, setLoQueVaEntendiendo] = useState("");

  // ¿Por qué useRef?
  // El acelerómetro y el micrófono "se quedan" con los valores del principio.
  // Con useRef siempre leen el valor más reciente.
  // Por eso cada dato importante se guarda en los dos: en el estado (para la pantalla)
  // y en la ref (para los listeners).
  const campoActualRef = useRef(0);
  const modoDictadoRef = useRef(false); // true = al terminar un campo, sigue con el siguiente
  const escuchandoRef = useRef(false);
  const ultimaSacudidaRef = useRef(0);

  // Guarda el texto en el campo que corresponde según su número
  function guardarEnCampo(numeroCampo: number, texto: string) {
    if (numeroCampo === 0) {
      setNombre(limpiarNombre(texto));
    } else if (numeroCampo === 1) {
      setApellidoPaterno(limpiarNombre(texto));
    } else if (numeroCampo === 2) {
      setApellidoMaterno(limpiarNombre(texto));
    } else if (numeroCampo === 3) {
      setTelefono(limpiarTelefono(texto));
    } else if (numeroCampo === 4) {
      setCorreo(limpiarCorreo(texto));
    }
  }

  // Cambia al campo indicado (en la ref y en el estado)
  function cambiarCampo(numeroCampo: number) {
    campoActualRef.current = numeroCampo;
    setCampoActual(numeroCampo);
  }

  // Enciende el micrófono para el campo que toca
  function encenderMicrofono() {
    escuchandoRef.current = true;
    setEscuchando(true);
    setLoQueVaEntendiendo("");

    ExpoSpeechRecognitionModule.start({
      lang: "es-MX",
      interimResults: true, // muestra lo que va entendiendo mientras hablas
      continuous: false, // se apaga solo cuando dejas de hablar
    });
  }

  // Se llama cuando sacudes el celular
  async function iniciarDictado() {
    // Si el micrófono ya está encendido, no hace nada
    if (escuchandoRef.current === true) {
      return;
    }

    // Si ya se llenaron todos los campos, empieza otra vez desde el primero
    if (campoActualRef.current >= TOTAL_CAMPOS) {
      cambiarCampo(0);
    }

    // Pide permiso para usar el micrófono
    const permiso = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (permiso.granted === false) {
      Alert.alert(
        "Permiso necesario",
        "Activa el micrófono para dictar el formulario.",
      );
      return;
    }

    modoDictadoRef.current = true;
    encenderMicrofono();
  }

  // Decide qué hacer con cada sacudida
  function revisarSacudida(tiempoDesdeUltima: number) {
    // Si el formulario NO está completo, basta una sacudida
    if (campoActualRef.current < TOTAL_CAMPOS) {
      iniciarDictado();
      return;
    }

    // Si el formulario YA está completo, el dictado queda terminado.
    // Solo vuelve a empezar si esta sacudida llegó poco después de la anterior
    // (dos sacudidas seguidas).
    if (tiempoDesdeUltima < TIEMPO_DOBLE_SACUDIDA) {
      iniciarDictado();
    }
  }

  // EVENTO 1: el micrófono entendió algo
  useSpeechRecognitionEvent("result", (evento) => {
    let texto = "";
    if (evento.results[0]) {
      texto = evento.results[0].transcript;
    }

    // Si todavía no termina de hablar, solo lo muestra en pantalla
    if (evento.isFinal === false) {
      setLoQueVaEntendiendo(texto);
      return;
    }

    // Ya terminó de hablar: guarda el texto y pasa al siguiente campo
    if (campoActualRef.current < TOTAL_CAMPOS) {
      guardarEnCampo(campoActualRef.current, texto);
      cambiarCampo(campoActualRef.current + 1);
    }
  });

  // EVENTO 2: el micrófono se apagó
  useSpeechRecognitionEvent("end", () => {
    escuchandoRef.current = false;
    setEscuchando(false);
    setLoQueVaEntendiendo("");

    // Si todavía quedan campos, espera un momento y escucha el siguiente
    if (
      modoDictadoRef.current === true &&
      campoActualRef.current < TOTAL_CAMPOS
    ) {
      setTimeout(encenderMicrofono, TIEMPO_ENTRE_CAMPOS);
    } else {
      modoDictadoRef.current = false;
    }
  });

  // EVENTO 3: hubo un error (por ejemplo, no se escuchó nada)
  // Se queda en el mismo campo para que vuelvas a sacudir
  useSpeechRecognitionEvent("error", (evento) => {
    modoDictadoRef.current = false;
    if (evento.error !== "aborted") {
      Alert.alert(
        "No te escuché",
        "Sacude el celular otra vez para dictar este campo.",
      );
    }
  });

  // ACELERÓMETRO: revisa cada 100 ms si el celular se sacudió
  useEffect(() => {
    Accelerometer.setUpdateInterval(100);

    const suscripcion = Accelerometer.addListener((datos) => {
      // Calcula qué tan fuerte se movió el celular
      const fuerza = Math.sqrt(
        datos.x * datos.x + datos.y * datos.y + datos.z * datos.z,
      );
      const ahora = Date.now();
      const tiempoDesdeUltima = ahora - ultimaSacudidaRef.current;

      if (
        fuerza > FUERZA_SACUDIDA &&
        tiempoDesdeUltima > TIEMPO_ENTRE_SACUDIDAS
      ) {
        ultimaSacudidaRef.current = ahora;
        revisarSacudida(tiempoDesdeUltima);
      }
    });

    // Al salir de la pantalla: apaga el acelerómetro y el micrófono
    return () => {
      suscripcion.remove();
      ExpoSpeechRecognitionModule.abort();
    };
  }, []);

  // Texto de ayuda que se muestra arriba del formulario
  let mensaje = "";
  if (escuchando === true) {
    mensaje =
      "🎤 Escuchando: " +
      NOMBRES_CAMPOS[campoActual] +
      "… " +
      loQueVaEntendiendo;
  } else if (campoActual < TOTAL_CAMPOS) {
    mensaje = "Sacude el celular para dictar: " + NOMBRES_CAMPOS[campoActual];
  } else {
    mensaje =
      "Formulario completo. Sacude dos veces seguidas para dictar de nuevo.";
  }

  // Pone el borde verde al campo que se está escuchando
  function estiloDelCampo(numeroCampo: number) {
    if (escuchando === true && campoActual === numeroCampo) {
      return [estilos.inputNombre, { borderColor: "#2e7d32", borderWidth: 2 }];
    }
    return estilos.inputNombre;
  }

  return (
    <View style={estilos.principal}>
      <Text style={estilos.textoTitulo}>FORMULARIO PARA ACELERÓMETRO</Text>

      <Text>{mensaje}</Text>

      {/* Campo 0: Nombre */}
      <Text>Nombre</Text>
      <TextInput
        style={estiloDelCampo(0)}
        value={nombre}
        onChangeText={setNombre}
        autoCapitalize="words"
      />

      {/* Campo 1: Apellido paterno */}
      <Text>Apellido paterno</Text>
      <TextInput
        style={estiloDelCampo(1)}
        value={apellidoPaterno}
        onChangeText={setApellidoPaterno}
        autoCapitalize="words"
      />

      {/* Campo 2: Apellido materno */}
      <Text>Apellido materno</Text>
      <TextInput
        style={estiloDelCampo(2)}
        value={apellidoMaterno}
        onChangeText={setApellidoMaterno}
        autoCapitalize="words"
      />

      {/* Campo 3: Teléfono */}
      <Text>Teléfono</Text>
      <TextInput
        style={estiloDelCampo(3)}
        value={telefono}
        onChangeText={setTelefono}
        keyboardType="phone-pad"
      />

      {/* Campo 4: Correo */}
      <Text>Correo electrónico</Text>
      <TextInput
        style={estiloDelCampo(4)}
        value={correo}
        onChangeText={setCorreo}
        keyboardType="email-address"
        autoCapitalize="none"
      />

      <TouchableOpacity style={estilos.botonEnviar}>
        <Text style={estilos.textoEnviar}>Enviar</Text>
      </TouchableOpacity>
    </View>
  );
}
