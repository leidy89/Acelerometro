import { StyleSheet } from "react-native";

export const estilosFormulario = StyleSheet.create({
  principal: {
    marginTop: 40,
    marginHorizontal: 15,
    flex: 1,
  },
  textoTitulo: {
    textAlign: "center",
    color: "purple",
    fontWeight: "bold",
    marginBottom: 20,
    fontSize: 20,
  },
  inputNombre: {
    borderColor: "#D8B4FE",
    borderWidth: 1,
    borderRadius: 10,
    marginBottom: 15,
  },
  botonEnviar: {
    marginTop: 20,
    backgroundColor: "purple",
    borderRadius: 10,
    justifyContent: "center",
    width: 100,
    padding: 10,
    alignItems: "center",
  },
  textoEnviar: {
    color: "white",
    fontWeight: "bold",
  },
});
